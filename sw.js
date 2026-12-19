// Service worker de Prioridades: recibe los avisos (Web Push) aunque la página esté cerrada,
// muestra la notificación de Windows y pone el contador en el ícono de la app instalada.
// Los manda la función prioridades-push de Supabase cuando otra persona agrega,
// completa o sube algo al puesto #1.
//
// El contador lleva su propia cuenta (guardada en Cache Storage): en Windows la notificación
// se esconde sola a los pocos segundos y el navegador la da por cerrada, así que contar
// notificaciones abiertas lo dejaría en cero. Solo se pone en cero cuando la persona mira la lista.

const ESTADO = 'prioridades-estado';
const CLAVE = 'contador-no-vistos';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function leerContador() {
  const r = await (await caches.open(ESTADO)).match(CLAVE);
  return r ? Number(await r.text()) || 0 : 0;
}

async function guardarContador(n) {
  await (await caches.open(ESTADO)).put(CLAVE, new Response(String(n)));
  if (!('setAppBadge' in navigator)) return;
  if (n > 0) await navigator.setAppBadge(n);
  else await navigator.clearAppBadge();
}

self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    ventanas.forEach((c) => c.postMessage({ tipo: 'novedad', texto: d.texto }));
    // Si la lista está a la vista, ya se actualizó sola: no hace falta molestar.
    if (ventanas.some((c) => c.visibilityState === 'visible' && c.focused)) return;
    await guardarContador((await leerContador()) + 1);
    await self.registration.showNotification(d.titulo || 'Prioridades', {
      body: d.texto || 'Hubo un cambio en la lista.',
      icon: 'icono-192.png',
      tag: `prioridades-${Date.now()}`,
    });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const propia = ventanas.find((c) => c.url.startsWith(self.registration.scope));
    if (propia) await propia.focus();
    else await self.clients.openWindow(self.registration.scope);
    // Al quedar a la vista, la página manda "visto" y el contador vuelve a cero.
  })());
});

// La página avisa cuando la persona la mira: contador a cero y fuera las notificaciones.
self.addEventListener('message', (e) => {
  if (e.data?.tipo !== 'visto') return;
  e.waitUntil((async () => {
    (await self.registration.getNotifications()).forEach((n) => n.close());
    await guardarContador(0);
  })());
});
