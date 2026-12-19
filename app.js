// Code Tasks: tablero de tareas de código del equipo (To Do, Doing, To Review, Done).
// - Login y datos: /sesion.js (Google + Supabase; solo miembros). Escribe con las funciones
//   code_task_* de la base, que firman el historial (tabla cambios) y disparan los avisos.
// - "Sin ver": la vista code_tasks_tablero dice qué tareas cambiaron desde que cada persona
//   las abrió. Abrir la ficha las da por vistas (code_task_visto).
// - Fotos: bucket privado "code-tasks", con URLs firmadas de 1 h.
// - En vivo: la base manda un aviso "cambio" por Realtime y la página recarga.
// - Notificaciones de Windows y contador del ícono: sw.js + función code-tasks-push.
import Sortable from './vendor/sortable.js';

const COLUMNAS = [
  { id: 'todo', nombre: 'To Do' },
  { id: 'doing', nombre: 'Doing' },
  { id: 'review', nombre: 'To Review' },
  { id: 'done', nombre: 'Done' },
];
const BUCKET = 'code-tasks';
const TITULO = document.title;

const $ = (sel) => document.querySelector(sel);
function crear(tag, clase, texto) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (texto != null) e.textContent = texto;
  return e;
}
const corto = (quien) => (quien ?? '').split('@')[0];
let miembros = []; // [{ email, nombre }] para el selector de asignado
// Nombre para mostrar: el de miembros si lo tiene, si no lo que va antes de la @.
const nombreDe = (email) =>
  miembros.find((m) => m.email.toLowerCase() === (email ?? '').toLowerCase())?.nombre?.trim() || corto(email);
const iniciales = (nombre) => nombre.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
const fecha = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

let supabase = null;
let supabaseUrl = '';
let yo = '';
let tareas = [];        // las del tablero (sin archivadas)
let fichaId = null;     // tarea abierta en la ficha
let arrastrando = false;
let enCurso = 0;
let atrasado = false;

function avisar(texto) {
  $('#aviso').textContent = texto ?? '';
  $('#aviso').hidden = !texto;
}
function avisarFicha(texto) {
  $('#f-aviso').textContent = texto ?? '';
  $('#f-aviso').hidden = !texto;
}

async function q(pedido) {
  const { data, error } = await pedido;
  if (error) throw new Error(error.message);
  return data;
}
const rpc = (fn, args) => q(supabase.rpc(fn, args));

// ---------- Recarga ----------
async function ejecutar(accion, enFicha = false) {
  enCurso++;
  try {
    await accion();
    enFicha ? avisarFicha('') : avisar('');
  } catch (e) {
    enFicha ? avisarFicha(e.message) : avisar(e.message);
  } finally {
    enCurso--;
  }
  await refrescarAhora();
}

async function refrescarAhora() {
  if (enCurso || arrastrando) { atrasado = true; return; }
  atrasado = false;
  try {
    await cargarTablero();
    if (!$('#archivo').hidden) await cargarArchivo();
    if (fichaId) await refrescarFicha();
  } catch (e) {
    avisar(e.message);
  }
}

let timer = 0;
function refrescar() {
  clearTimeout(timer);
  timer = setTimeout(refrescarAhora, 250);
}

// ---------- Tablero ----------
function armarTablero() {
  for (const c of COLUMNAS) {
    const sec = crear('section', 'columna');
    sec.dataset.col = c.id;
    const cabeza = crear('header', 'cabeza');
    cabeza.append(crear('h2', null, c.nombre), crear('span', 'cuenta'));

    const ol = crear('ol', 'tarjetas');
    ol.dataset.col = c.id;
    ol.addEventListener('click', (e) => {
      const li = e.target.closest('li.tarjeta');
      if (li) abrirFicha(li.dataset.id);
    });

    const form = crear('form', 'nueva');
    const input = crear('input');
    input.placeholder = '+ Nueva tarea';
    input.maxLength = 200;
    input.setAttribute('aria-label', `Nueva tarea en ${c.nombre}`);
    // Botón 🐞: la próxima que se cree en esta columna sale como bug.
    const esBug = crear('button', 'tipo-nueva', '🐞');
    esBug.type = 'button';
    esBug.setAttribute('aria-pressed', 'false');
    const pintarBug = () => {
      const bug = esBug.getAttribute('aria-pressed') === 'true';
      esBug.title = bug ? 'Se va a crear como bug (toca para que sea task)' : 'Crear como bug';
      input.placeholder = bug ? '+ Nuevo bug' : '+ Nueva tarea';
      form.classList.toggle('bug', bug);
    };
    esBug.addEventListener('click', () => {
      esBug.setAttribute('aria-pressed', String(esBug.getAttribute('aria-pressed') !== 'true'));
      pintarBug();
      input.focus();
    });
    pintarBug();
    form.append(input, esBug);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const titulo = input.value.trim();
      if (!titulo) return;
      input.value = '';
      const tipo = esBug.getAttribute('aria-pressed') === 'true' ? 'bug' : 'task';
      ejecutar(() => rpc('code_task_crear', { p_titulo: titulo, p_columna: c.id, p_tipo: tipo }));
    });

    sec.append(cabeza, ol, form);
    $('#tablero').append(sec);

    Sortable.create(ol, {
      group: 'tablero',
      animation: 150,
      forceFallback: true,
      fallbackTolerance: 3,
      delay: 150,
      delayOnTouchOnly: true, // en el celular: mantener apretado para no pelear con el scroll
      ghostClass: 'fantasma',
      chosenClass: 'elegida',
      onStart: () => (arrastrando = true),
      onEnd: (e) => {
        arrastrando = false;
        if (e.from === e.to && e.oldIndex === e.newIndex) {
          if (atrasado) refrescar();
          return;
        }
        contarColumnas();
        const id = e.item.dataset.id;
        const columna = e.to.dataset.col;
        const antesDe = e.item.nextElementSibling?.dataset.id ?? null;
        ejecutar(() => rpc('code_task_mover', { p_id: id, p_columna: columna, p_antes_de: antesDe }));
      },
    });
  }
}

function tarjeta(t) {
  const li = crear('li', `tarjeta${t.sin_ver ? ' sin-ver' : ''}`);
  li.dataset.id = t.id;
  if (t.sin_ver) {
    const punto = crear('span', 'punto');
    punto.title = `Cambió desde que la viste (${corto(t.ultimo_cambio_por)})`;
    li.append(punto);
  }
  if (t.tipo === 'bug') li.append(crear('span', 'etiqueta-bug', '🐞 Bug'));
  li.append(crear('span', 't', t.titulo));
  const pie = crear('span', 'pie');
  const partes = [];
  if (t.n_imagenes) partes.push(`📷 ${t.n_imagenes}`);
  if (t.n_comentarios) partes.push(`💬 ${t.n_comentarios}`);
  pie.append(crear('span', 'meta', partes.join(' · ')));
  if (t.asignado) {
    const nombre = nombreDe(t.asignado);
    const chip = crear('span', `asignado${t.asignado.toLowerCase() === yo ? ' yo' : ''}`);
    chip.title = `Asignada a ${nombre}`;
    chip.append(crear('span', 'inicial', iniciales(nombre)), crear('span', null, nombre));
    pie.append(chip);
  }
  li.append(pie);
  return li;
}

async function cargarTablero() {
  tareas = await q(supabase.from('code_tasks_tablero').select('*').is('archivada', null).order('orden'));
  if (arrastrando) { atrasado = true; return; }
  for (const c of COLUMNAS) {
    document.querySelector(`ol[data-col="${c.id}"]`)
      .replaceChildren(...tareas.filter((t) => t.columna === c.id).map(tarjeta));
  }
  contarColumnas();
  mostrarSinVer();
}

function contarColumnas() {
  document.querySelectorAll('ol.tarjetas').forEach((ol) => {
    ol.closest('.columna').querySelector('.cuenta').textContent = ol.children.length || '';
  });
}

// Título "(n)", punto en el ícono de la pestaña, contador del ícono de la app y aviso arriba.
function mostrarSinVer() {
  const ids = tareas.filter((t) => t.sin_ver && t.id !== fichaId).map((t) => t.id);
  const n = ids.length;
  document.title = n ? `(${n}) ${TITULO}` : TITULO;
  $('#favicon').href = n ? 'favicon-aviso.png' : 'favicon.png';
  $('#pendientes').hidden = !n;
  $('#pendientes').textContent = n === 1 ? '● 1 tarea con cambios' : `● ${n} tareas con cambios`;
  if ('setAppBadge' in navigator) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
  navigator.serviceWorker?.ready
    .then((reg) => reg.active?.postMessage({ tipo: 'sincronizar', ids }))
    .catch(() => {});
}

// ---------- Archivo ----------
async function cargarArchivo() {
  const lista = await q(
    supabase.from('code_tasks_tablero').select('*').not('archivada', 'is', null).order('archivada', { ascending: false }),
  );
  $('#archivo-vacio').hidden = lista.length > 0;
  $('#archivo-lista').replaceChildren(
    ...lista.map((t) => {
      const li = crear('li', 'archivada');
      const titulo = crear('button', 'link', t.tipo === 'bug' ? `🐞 ${t.titulo}` : t.titulo);
      titulo.type = 'button';
      titulo.addEventListener('click', () => abrirFicha(t.id));
      const meta = crear('span', 'meta', `${COLUMNAS.find((c) => c.id === t.columna)?.nombre} · archivada ${fecha(t.archivada)}`);
      const restaurar = crear('button', 'extra', '↩ Restaurar');
      restaurar.type = 'button';
      restaurar.addEventListener('click', () => ejecutar(() => rpc('code_task_restaurar', { p_id: t.id })));
      li.append(titulo, meta, restaurar);
      return li;
    }),
  );
}

$('#btn-archivo').addEventListener('click', async () => {
  const ver = $('#archivo').hidden;
  $('#archivo').hidden = !ver;
  $('#tablero').hidden = ver;
  $('#btn-archivo').textContent = ver ? '← Tablero' : '🗄 Archivadas';
  if (ver) await cargarArchivo().catch((e) => avisar(e.message));
});

// ---------- Fotos ----------
const urlsFirmadas = new Map(); // src -> { url, vence }

async function firmar(srcs) {
  const faltan = [...new Set(srcs)].filter((s) => !(urlsFirmadas.get(s)?.vence > Date.now()));
  if (faltan.length) {
    const r = await q(supabase.storage.from(BUCKET).createSignedUrls(faltan, 3600));
    r.forEach((x) => x.signedUrl && urlsFirmadas.set(x.path, { url: x.signedUrl, vence: Date.now() + 3500_000 }));
  }
  return srcs.map((s) => urlsFirmadas.get(s)?.url ?? '');
}

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

// Sube una imagen (nombre = su hash: la misma imagen no se guarda dos veces) y devuelve { src }.
async function subirImagen(file) {
  if (!EXT[file.type]) throw new Error('Solo se aceptan fotos JPG, PNG, WEBP o GIF.');
  if (file.size > 15 * 1024 * 1024) throw new Error('La foto pesa más de 15 MB.');
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))]
    .map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
  const src = `img/${hash}.${EXT[file.type]}`;
  const { error } = await supabase.storage.from(BUCKET).upload(src, file, { contentType: file.type, upsert: false });
  if (error && !/exist|duplicate/i.test(error.message)) throw new Error(`No se pudo subir la foto: ${error.message}`);
  return { src };
}

async function dibujarFotos(contenedor, imagenes, onQuitar) {
  const urls = await firmar(imagenes.map((i) => i.src));
  contenedor.replaceChildren(
    ...imagenes.map((img, i) => {
      const fig = crear('figure', 'foto');
      const im = crear('img');
      im.src = urls[i];
      im.alt = '';
      im.loading = 'lazy';
      im.addEventListener('click', () => verImagen(urls[i]));
      fig.append(im);
      if (onQuitar) {
        const b = crear('button', 'quitar', '✕');
        b.type = 'button';
        b.title = 'Quitar foto';
        b.addEventListener('click', () => onQuitar(img.src));
        fig.append(b);
      }
      return fig;
    }),
  );
}

function verImagen(url) {
  if (!url) return;
  $('#visor-img').src = url;
  $('#visor').showModal();
}
$('#visor').addEventListener('click', () => $('#visor').close());

const archivosDe = (lista) => [...(lista ?? [])].filter((f) => f.type.startsWith('image/'));

async function agregarFotos(files) {
  const id = fichaId;
  if (!id || !files.length) return;
  avisarFicha(files.length === 1 ? 'Subiendo la foto…' : `Subiendo ${files.length} fotos…`);
  await ejecutar(async () => {
    const nuevas = [];
    for (const f of files) nuevas.push(await subirImagen(f));
    const { imagenes } = await q(supabase.from('code_tasks').select('imagenes').eq('id', id).single());
    const ya = new Set(imagenes.map((i) => i.src));
    await q(supabase.from('code_tasks').update({ imagenes: [...imagenes, ...nuevas.filter((n) => !ya.has(n.src))] }).eq('id', id));
  }, true);
}

async function quitarFoto(src) {
  const id = fichaId;
  if (!id || !confirm('¿Quitar esta foto de la tarea?')) return;
  await ejecutar(async () => {
    const { imagenes } = await q(supabase.from('code_tasks').select('imagenes').eq('id', id).single());
    await q(supabase.from('code_tasks').update({ imagenes: imagenes.filter((i) => i.src !== src) }).eq('id', id));
  }, true);
}

// ---------- Ficha de una tarea ----------
const ficha = $('#ficha');
let adjuntos = []; // fotos esperando para el próximo comentario
const vistosPedidos = new Set(); // "<id>|<último cambio>" ya marcados como vistos

async function abrirFicha(id) {
  if (fichaId !== id) {
    $('#f-comentario').value = '';
    adjuntos = [];
    dibujarAdjuntos();
    avisarFicha('');
  }
  fichaId = id;
  if (!ficha.open) ficha.showModal();
  mostrarSinVer();
  try {
    await refrescarFicha();
  } catch (e) {
    avisarFicha(e.message);
  }
}

function cerrarFicha() {
  fichaId = null;
  if (ficha.open) ficha.close();
}
ficha.addEventListener('close', () => {
  fichaId = null;
  refrescar();
});
ficha.addEventListener('click', (e) => {
  if (e.target === ficha) ficha.close(); // clic afuera
});
$('#f-cerrar').addEventListener('click', () => ficha.close());

async function refrescarFicha() {
  const id = fichaId;
  const [t, comentarios] = await Promise.all([
    q(supabase.from('code_tasks').select('*').eq('id', id).maybeSingle()),
    q(supabase.from('code_tasks_comentarios').select('*').eq('task_id', id).order('creado')),
  ]);
  if (id !== fichaId) return;
  if (!t) {
    cerrarFicha();
    avisar('Esa tarea ya no existe.');
    return;
  }
  if (document.activeElement !== $('#f-titulo')) $('#f-titulo').value = t.titulo;
  if (document.activeElement !== $('#f-desc')) $('#f-desc').value = t.descripcion;
  $('#f-columna').value = t.columna;
  $('#f-columna').disabled = !!t.archivada;
  $('#f-tipo').value = t.tipo;
  llenarAsignados(t.asignado);
  $('#f-asignado').value = t.asignado ?? '';
  $('#f-meta').textContent =
    `Creada por ${corto(t.creado_por)} · ${fecha(t.creado)}` + (t.archivada ? ` · Archivada ${fecha(t.archivada)}` : '');
  $('#f-archivar').hidden = !!t.archivada;
  $('#f-restaurar').hidden = !t.archivada;
  await dibujarFotos($('#f-fotos'), t.imagenes, quitarFoto);
  await dibujarComentarios(comentarios);

  // Abrirla (o tenerla abierta mientras cambia) la da por vista.
  // Una sola vez por cada cambio nuevo: si fallara, no queda pidiendo en bucle.
  const estado = tareas.find((x) => x.id === id);
  const marca = `${id}|${estado?.ultimo_cambio ?? t.version}`;
  if ((!estado || estado.sin_ver) && !vistosPedidos.has(marca)) {
    vistosPedidos.add(marca);
    await rpc('code_task_visto', { p_id: id }).catch(() => {});
    if (estado?.sin_ver) refrescar();
  }
}

async function dibujarComentarios(lista) {
  const nodos = [];
  for (const c of lista) {
    const art = crear('article', 'comentario');
    const cabeza = crear('header');
    cabeza.append(crear('strong', null, corto(c.autor)), crear('time', null, fecha(c.creado)));
    if (c.autor?.toLowerCase() === yo) {
      const borrar = crear('button', 'link chico', 'Borrar');
      borrar.type = 'button';
      borrar.addEventListener('click', () => {
        if (confirm('¿Borrar tu comentario?')) {
          ejecutar(() => q(supabase.from('code_tasks_comentarios').delete().eq('id', c.id)), true);
        }
      });
      cabeza.append(borrar);
    }
    art.append(cabeza);
    if (c.texto) art.append(crear('p', 'texto', c.texto));
    if (c.imagenes.length) {
      const fotos = crear('div', 'fotos');
      await dibujarFotos(fotos, c.imagenes, null);
      art.append(fotos);
    }
    nodos.push(art);
  }
  $('#f-comentarios').replaceChildren(...nodos);
  $('#f-sin-comentarios').hidden = lista.length > 0;
}

function dibujarAdjuntos() {
  $('#f-adjuntos').replaceChildren(
    ...adjuntos.map((f, i) => {
      const fig = crear('figure', 'foto');
      const im = crear('img');
      im.src = URL.createObjectURL(f);
      im.onload = () => URL.revokeObjectURL(im.src);
      const b = crear('button', 'quitar', '✕');
      b.type = 'button';
      b.title = 'Quitar';
      b.addEventListener('click', () => {
        adjuntos.splice(i, 1);
        dibujarAdjuntos();
      });
      fig.append(im, b);
      return fig;
    }),
  );
}

async function comentar() {
  const texto = $('#f-comentario').value.trim();
  const id = fichaId;
  if (!id || (!texto && !adjuntos.length)) return;
  $('#f-enviar').disabled = true;
  const fotos = adjuntos;
  await ejecutar(async () => {
    const imagenes = [];
    for (const f of fotos) imagenes.push(await subirImagen(f));
    await rpc('code_task_comentar', { p_id: id, p_texto: texto, p_imagenes: imagenes });
    $('#f-comentario').value = '';
    adjuntos = [];
    dibujarAdjuntos();
  }, true);
  $('#f-enviar').disabled = false;
}

$('#f-enviar').addEventListener('click', comentar);
$('#f-comentario').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    comentar();
  }
});
$('#f-adjuntar').addEventListener('change', (e) => {
  adjuntos.push(...archivosDe(e.target.files));
  e.target.value = '';
  dibujarAdjuntos();
});
$('#f-subir').addEventListener('change', (e) => {
  agregarFotos(archivosDe(e.target.files));
  e.target.value = '';
});

// Pegar o arrastrar fotos: en la zona de comentario van al comentario; en el resto, a la tarea.
function recibirFotos(files, destino) {
  if (!files.length) return false;
  if (destino?.closest('#f-redactar')) {
    adjuntos.push(...files);
    dibujarAdjuntos();
  } else {
    agregarFotos(files);
  }
  return true;
}
ficha.addEventListener('paste', (e) => {
  if (recibirFotos(archivosDe(e.clipboardData?.files), e.target)) e.preventDefault();
});
ficha.addEventListener('dragover', (e) => {
  if ([...(e.dataTransfer?.types ?? [])].includes('Files')) e.preventDefault();
});
ficha.addEventListener('drop', (e) => {
  if (recibirFotos(archivosDe(e.dataTransfer?.files), e.target)) e.preventDefault();
});

$('#f-titulo').addEventListener('change', () => {
  const titulo = $('#f-titulo').value.trim();
  const id = fichaId;
  if (!titulo) return refrescarFicha();
  ejecutar(() => rpc('code_task_editar', { p_id: id, p_titulo: titulo }), true);
});
$('#f-desc').addEventListener('change', () => {
  const id = fichaId;
  ejecutar(() => rpc('code_task_editar', { p_id: id, p_descripcion: $('#f-desc').value }), true);
});
// Opciones del selector de asignado: Nadie + miembros (y el asignado actual aunque ya no sea miembro).
function llenarAsignados(actual) {
  const lista = [...miembros].sort((a, b) => nombreDe(a.email).localeCompare(nombreDe(b.email)));
  const opciones = [['', 'Nadie'], ...lista.map((m) => [m.email.toLowerCase(), nombreDe(m.email)])];
  if (actual && !opciones.some(([v]) => v === actual)) opciones.push([actual, nombreDe(actual)]);
  $('#f-asignado').replaceChildren(
    ...opciones.map(([v, texto]) => {
      const o = crear('option', null, v === yo ? `${texto} (yo)` : texto);
      o.value = v;
      return o;
    }),
  );
}

$('#f-tipo').addEventListener('change', () => {
  const id = fichaId;
  ejecutar(() => rpc('code_task_editar', { p_id: id, p_tipo: $('#f-tipo').value }), true);
});
$('#f-asignado').addEventListener('change', () => {
  const id = fichaId;
  ejecutar(() => rpc('code_task_asignar', { p_id: id, p_asignado: $('#f-asignado').value || null }), true);
});

$('#f-columna').addEventListener('change', () => {
  const id = fichaId;
  ejecutar(() => rpc('code_task_mover', { p_id: id, p_columna: $('#f-columna').value, p_antes_de: null }), true);
});
$('#f-archivar').addEventListener('click', () => {
  const id = fichaId;
  cerrarFicha();
  ejecutar(() => rpc('code_task_archivar', { p_id: id }));
});
$('#f-restaurar').addEventListener('click', () => {
  const id = fichaId;
  ejecutar(() => rpc('code_task_restaurar', { p_id: id }), true);
});

// ---------- App instalable y notificaciones de Windows ----------
let pedidoInstalar = null;
window.addEventListener('beforeinstallprompt', (e) => {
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

const deB64url = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));

async function prepararAvisos() {
  if (!('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register('sw.js');
  const reg = await navigator.serviceWorker.ready;
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.tipo === 'novedad') refrescar();
    if (e.data?.tipo === 'abrir' && e.data.task) abrirFicha(e.data.task);
  });
  mostrarSinVer();

  if (!('PushManager' in window) || !('Notification' in window)) return;
  const boton = $('#btn-avisos');
  const pintar = (activo) => {
    boton.hidden = false;
    boton.classList.toggle('activo', activo);
    boton.textContent = activo ? '🔔 Avisos activados' : '🔔 Activar avisos';
    boton.title = activo
      ? 'Toca para dejar de recibir notificaciones en este navegador'
      : 'Recibir una notificación de Windows cuando otra persona cambie una tarea: la cree, la mueva, la edite, le ponga fotos, la comente o la archive';
  };
  const guardar = async (sub) => {
    const j = sub.toJSON();
    await q(supabase.from('code_tasks_suscripciones').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }));
  };

  let sub = await reg.pushManager.getSubscription();
  if (sub && Notification.permission === 'granted') {
    guardar(sub).catch((e) => avisar(`No se pudieron guardar los avisos: ${e.message}`));
    pintar(true);
  } else {
    pintar(false);
  }

  boton.addEventListener('click', async () => {
    try {
      if (sub) {
        await q(supabase.from('code_tasks_suscripciones').delete().eq('endpoint', sub.endpoint));
        await sub.unsubscribe();
        sub = null;
        pintar(false);
        return;
      }
      if ((await Notification.requestPermission()) !== 'granted') {
        avisar('El navegador no dio permiso para notificaciones. Se habilita desde el candado de la barra de direcciones.');
        return;
      }
      const { clavePublica } = await (await fetch(`${supabaseUrl}/functions/v1/code-tasks-push`)).json();
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64url(clavePublica) });
      await guardar(sub);
      pintar(true);
      avisar('');
    } catch (e) {
      avisar(e.message);
    }
  });
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && supabase) refrescar();
});

// ---------- Arranque ----------
try {
  const sesion = await import('/sesion.js');
  const { email } = await sesion.exigirSesion();
  supabase = sesion.supabase;
  supabaseUrl = sesion.SUPABASE_URL;
  yo = (email ?? '').toLowerCase();
  miembros = await q(supabase.from('miembros').select('email, nombre'));

  armarTablero();
  supabase.channel('code-tasks').on('broadcast', { event: 'cambio' }, refrescar).subscribe();
  await cargarTablero();
  avisar('');
  prepararAvisos().catch((e) => console.error('avisos', e));

  // Desde una notificación: ?task=<id> abre esa tarea.
  const pedida = new URLSearchParams(location.search).get('task');
  if (pedida) {
    history.replaceState(null, '', location.pathname);
    abrirFicha(pedida);
  }
} catch (e) {
  avisar(e.message || String(e));
}
