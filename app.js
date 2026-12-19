// Lista de prioridades del equipo: el orden es la prioridad (arriba = más importante).
// La misma lista se usa en dos lugares:
//   - En el portal (bff.elissirgames.com/prioridades/), con el login de Google de /sesion.js.
//     Lee y escribe directo en Supabase; los permisos los pone la base (solo miembros).
//   - Dentro de Discord (Activity). Ahí no hay login de Google ni acceso a internet:
//     todo pasa por el proxy de Discord (URL mappings "/" y "/supabase") y entra con Discord
//     a través de la función prioridades-discord, que solo deja pasar al servidor del equipo.
// Escribe siempre con las funciones prioridad_* de la base: firman el historial (tabla cambios),
// y un trigger avisa en el canal de Discord y a las páginas abiertas.
import Sortable from './vendor/sortable.js';

const CLIENT_ID = '1583872349730504726';
const CLAVE_PUBLICA = 'sb_publishable_56xhxWo5aqu5Wwirhl9YHA_ah2jthil';
const enDiscord = new URLSearchParams(location.search).has('frame_id');

const $ = (sel) => document.querySelector(sel);
const listaEl = $('#lista');
const avisoEl = $('#aviso');
const input = $('#titulo');

let api = null;
let arrastrando = false;
let enCurso = 0;       // cambios propios esperando respuesta
let atrasado = false;  // llegó un aviso de cambio mientras tanto

function avisar(texto) {
  avisoEl.textContent = texto ?? '';
  avisoEl.hidden = !texto;
}

// ---------- Conexión: portal ----------
async function conectarPortal() {
  const { supabase, exigirSesion, SUPABASE_URL } = await import('/sesion.js');
  await exigirSesion();
  $('#volver').hidden = false;

  const listar = async () => {
    const { data, error } = await supabase
      .from('prioridades').select('id, titulo, creado_por').is('hecha', null).order('orden');
    if (error) throw new Error(error.message);
    return data;
  };
  const rpc = async (fn, args) => {
    const { error } = await supabase.rpc(fn, args);
    if (error) throw new Error(error.message);
    return listar();
  };
  return {
    supabase,
    supabaseUrl: SUPABASE_URL,
    listar,
    agregar: (titulo) => rpc('prioridad_agregar', { p_titulo: titulo }),
    mover: (id, antesDe) => rpc('prioridad_mover', { p_id: id, p_antes_de: antesDe }),
    completar: (id) => rpc('prioridad_completar', { p_id: id }),
    borrar: (id) => rpc('prioridad_borrar', { p_id: id }),
  };
}

// ---------- Conexión: Discord ----------
async function llamar(cuerpo) {
  const r = await fetch('/supabase/functions/v1/prioridades-discord', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Error del servidor (${r.status})`);
  return j;
}

async function conectarDiscord() {
  const [{ DiscordSDK }, { createClient }] = await Promise.all([
    import('./vendor/discord-sdk.js'),
    import('./vendor/supabase.js'),
  ]);
  const sdk = new DiscordSDK(CLIENT_ID);
  await sdk.ready();
  const { code } = await sdk.commands.authorize({
    client_id: CLIENT_ID,
    response_type: 'code',
    state: '',
    prompt: 'none',
    scope: ['identify', 'guilds'],
  });
  const login = await llamar({ accion: 'login', code });
  await sdk.commands.authenticate({ access_token: login.access_token });

  // Solo para enterarse de los cambios en vivo; los datos van por la función.
  const supabase = createClient(`${location.origin}/supabase/`, CLAVE_PUBLICA, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const op = (accion, extra = {}) => llamar({ accion, sesion: login.sesion, ...extra }).then((r) => r.items);
  return {
    supabase,
    listar: () => op('listar'),
    agregar: (titulo) => op('agregar', { titulo }),
    mover: (id, antesDe) => op('mover', { id, antesDe }),
    completar: (id) => op('completar', { id }),
    borrar: (id) => op('borrar', { id }),
  };
}

// ---------- Pantalla ----------
const nombreCorto = (quien) => (quien ?? '').split('@')[0];

function dibujar(items) {
  listaEl.replaceChildren(
    ...items.map((it) => {
      const li = document.createElement('li');
      li.dataset.id = it.id;
      li.innerHTML =
        '<span class="asa" aria-hidden="true">⠿</span>' +
        '<span class="n"></span>' +
        '<span class="cuerpo"><span class="t"></span><span class="quien"></span></span>' +
        '<button type="button" class="hecha" title="Completar (avisa en el canal)" aria-label="Completar">✓</button>' +
        '<button type="button" class="borrar" title="Borrar sin avisar" aria-label="Borrar">✕</button>';
      li.querySelector('.t').textContent = it.titulo;
      li.querySelector('.quien').textContent = nombreCorto(it.creado_por);
      return li;
    }),
  );
  numerar();
  $('#vacia').hidden = items.length > 0;
}

function numerar() {
  [...listaEl.children].forEach((li, i) => (li.querySelector('.n').textContent = i + 1));
}

// Corre un cambio propio y dibuja la lista que devuelve el servidor.
async function ejecutar(accion) {
  enCurso++;
  try {
    dibujar(await accion());
    avisar('');
  } catch (e) {
    avisar(e.message);
    atrasado = true;
  } finally {
    enCurso--;
    if (atrasado && !enCurso && !arrastrando) refrescar();
  }
}

let timer = 0;
function refrescar() {
  if (enCurso || arrastrando) { atrasado = true; return; }
  atrasado = false;
  clearTimeout(timer);
  timer = setTimeout(() => ejecutar(() => api.listar()), 250);
}

Sortable.create(listaEl, {
  animation: 150,
  forceFallback: true, // arrastre propio por puntero: funciona igual dentro del iframe de Discord
  fallbackTolerance: 3,
  delay: 150,
  delayOnTouchOnly: true, // en el celular: mantener apretado para no pelear con el scroll
  filter: 'button',
  preventOnFilter: false,
  ghostClass: 'fantasma',
  chosenClass: 'elegida',
  onStart: () => (arrastrando = true),
  onSort: numerar,
  onEnd: (e) => {
    arrastrando = false;
    if (e.oldIndex !== e.newIndex) {
      const antesDe = e.item.nextElementSibling?.dataset.id ?? null;
      ejecutar(() => api.mover(e.item.dataset.id, antesDe));
    } else if (atrasado) {
      refrescar();
    }
  },
});

listaEl.addEventListener('click', (e) => {
  const boton = e.target.closest('button');
  if (!boton || !api) return;
  const id = boton.closest('li').dataset.id;
  if (boton.classList.contains('hecha')) ejecutar(() => api.completar(id));
  if (boton.classList.contains('borrar') && confirm('¿Borrar esta tarea sin avisar en el canal?')) {
    ejecutar(() => api.borrar(id));
  }
});

$('#nueva').addEventListener('submit', (e) => {
  e.preventDefault();
  const titulo = input.value.trim();
  if (!titulo || !api) return;
  input.value = '';
  ejecutar(() => api.agregar(titulo));
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && api) refrescar();
});

// ---------- Avisos: app instalable, notificaciones de Windows y contador ----------
// Solo en el portal (dentro de Discord no hay notificaciones del navegador).
// Las notificaciones llegan aunque la página esté cerrada (sw.js); con la página abierta
// pero en segundo plano, además el título dice "(n)" y el ícono de la pestaña lleva un punto rojo.
const TITULO = document.title;
let novedades = 0;
let pedidoInstalar = null;

// Este evento puede llegar antes del login: se escucha desde el principio.
window.addEventListener('beforeinstallprompt', (e) => {
  if (enDiscord) return;
  e.preventDefault();
  pedidoInstalar = e;
  $('#btn-instalar').hidden = false;
});
window.addEventListener('appinstalled', () => ($('#btn-instalar').hidden = true));
$('#btn-instalar').addEventListener('click', async () => {
  if (!pedidoInstalar) return;
  pedidoInstalar.prompt();
  await pedidoInstalar.userChoice;
  pedidoInstalar = null;
  $('#btn-instalar').hidden = true;
});

const mirando = () => !document.hidden && document.hasFocus();

function marcarNovedad() {
  if (mirando()) return;
  novedades++;
  document.title = `(${novedades}) ${TITULO}`;
  $('#favicon').href = 'favicon-aviso.png';
}

function marcarVisto() {
  if (enDiscord) return;
  novedades = 0;
  document.title = TITULO;
  $('#favicon').href = 'favicon.png';
  navigator.clearAppBadge?.().catch(() => {});
  navigator.serviceWorker?.ready.then((reg) => reg.active?.postMessage({ tipo: 'visto' }));
}

const deB64url = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));

async function prepararAvisos() {
  if (!('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register('sw.js');
  const reg = await navigator.serviceWorker.ready;
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.tipo === 'novedad') marcarNovedad();
  });
  marcarVisto();

  if (!('PushManager' in window) || !('Notification' in window)) return;
  const boton = $('#btn-avisos');
  const pintar = (activo) => {
    boton.hidden = false;
    boton.classList.toggle('activo', activo);
    boton.textContent = activo ? '🔔 Avisos activados' : '🔔 Activar avisos';
    boton.title = activo
      ? 'Toca para dejar de recibir notificaciones en este navegador'
      : 'Recibir una notificación de Windows cuando otra persona cambie la lista';
  };
  const guardar = async (sub) => {
    const j = sub.toJSON();
    const { error } = await api.supabase
      .from('prioridades_suscripciones')
      .upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
    if (error) throw new Error(`No se pudieron guardar los avisos: ${error.message}`);
  };

  let sub = await reg.pushManager.getSubscription();
  if (sub && Notification.permission === 'granted') {
    guardar(sub).catch((e) => avisar(e.message)); // por si la base la borró
    pintar(true);
  } else {
    pintar(false);
  }

  boton.addEventListener('click', async () => {
    try {
      if (sub) {
        await api.supabase.from('prioridades_suscripciones').delete().eq('endpoint', sub.endpoint);
        await sub.unsubscribe();
        sub = null;
        pintar(false);
        return;
      }
      if ((await Notification.requestPermission()) !== 'granted') {
        avisar('El navegador no dio permiso para notificaciones. Se habilita desde el candado de la barra de direcciones.');
        return;
      }
      const r = await fetch(`${api.supabaseUrl}/functions/v1/prioridades-push`);
      const { clavePublica } = await r.json();
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64url(clavePublica) });
      await guardar(sub);
      pintar(true);
      avisar('');
    } catch (e) {
      avisar(e.message);
    }
  });
}

document.addEventListener('visibilitychange', () => mirando() && marcarVisto());
window.addEventListener('focus', marcarVisto);

// ---------- Arranque ----------
try {
  api = enDiscord ? await conectarDiscord() : await conectarPortal();
  if (!enDiscord) prepararAvisos().catch((e) => console.error('avisos', e));
  api.supabase
    .channel('prioridades')
    .on('broadcast', { event: 'cambio' }, refrescar)
    .subscribe();
  input.disabled = false;
  $('#nueva button').disabled = false;
  await ejecutar(() => api.listar());
} catch (e) {
  avisar(e.message || String(e));
}
