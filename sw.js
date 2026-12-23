// Service worker de Code Tasks: recibe los avisos (Web Push) aunque la página esté cerrada,
// muestra la notificación de Windows y pone en el ícono de la app instalada cuántas tareas
// tienen cambios sin ver. Los avisos los manda la función code-tasks-push de Supabase cuando
// cambia algo que le toca a esta persona; si hay más de 5 cambios seguidos llega un solo resumen.
//
// Guarda los ids de las tareas sin ver en Cache Storage: así el número sobrevive aunque Windows
// esconda la notificación. Cuando la página está abierta, manda la lista real ("sincronizar").

const ESTADO = 'code-tasks-estado';
const CLAVE = 'tareas-sin-ver';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function leerIds() {
  const r = await (await caches.open(ESTADO)).match(CLAVE);
  try { return new Set(r ? await r.json() : []); } catch { return new Set(); }
}

async function guardarIds(ids) {
  await (await caches.open(ESTADO)).put(CLAVE, new Response(JSON.stringify([...ids])));
  if (!('setAppBadge' in navigator)) return;
  if (ids.size) await navigator.setAppBadge(ids.size);
  else await navigator.clearAppBadge();
}

// De a uno: si llegan varios avisos juntos, no se pisan al leer y guardar los ids.
let cola = Promise.resolve();
function enSerie(accion) {
  const p = cola.then(accion);
  cola = p.catch(() => {});
  return p;
}

self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  const tasks = d.tasks ?? (d.task ? [d.task] : []);
  e.waitUntil(enSerie(async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    ventanas.forEach((c) => c.postMessage({ tipo: 'novedad', task: d.task }));
    const ids = await leerIds();
    tasks.forEach((id) => ids.add(id));
    await guardarIds(ids);
    // Si el tablero está a la vista, se actualiza solo: no hace falta la notificación.
    if (ventanas.some((c) => c.visibilityState === 'visible' && c.focused)) return;
    await self.registration.showNotification(d.titulo || 'Code Tasks', {
      body: d.texto || 'Hubo un cambio en el tablero.',
      icon: 'icono-192.png',
      // Un resumen nuevo reemplaza al anterior; los sueltos se muestran cada uno por su lado.
      ...(d.resumen ? { tag: 'code-tasks-resumen', renotify: true } : { tag: `code-tasks-${crypto.randomUUID()}` }),
      data: { task: d.task ?? null, tasks },
    });
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const task = e.notification.data?.task;
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const propia = ventanas.find((c) => c.url.startsWith(self.registration.scope));
    if (propia) {
      await propia.focus();
      if (task) propia.postMessage({ tipo: 'abrir', task });
    } else {
      await self.clients.openWindow(self.registration.scope + (task ? `?task=${task}` : ''));
    }
  })());
});

// La página manda la lista real de tareas sin ver: se corrige el número y se cierran
// las notificaciones de tareas que ya se vieron.
self.addEventListener('message', (e) => {
  if (e.data?.tipo !== 'sincronizar') return;
  e.waitUntil(enSerie(async () => {
    const ids = new Set(e.data.ids ?? []);
    await guardarIds(ids);
    for (const n of await self.registration.getNotifications()) {
      const suyas = n.data?.tasks ?? [n.data?.task];
      if (!suyas.some((id) => ids.has(id))) n.close();
    }
  }));
});
