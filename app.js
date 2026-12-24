// Code Tasks: tablero de tareas de código del equipo (To Do, Doing, To Review, Done).
// - Login y datos: /sesion.js (Google + Supabase; solo miembros). Escribe con las funciones
//   code_task_* de la base, que firman el historial (tabla cambios) y disparan los avisos.
// - "Sin ver": la vista code_tasks_tablero dice qué tareas cambiaron desde que cada persona
//   las abrió. Abrir la ficha las da por vistas (code_task_visto).
// - Historial: la vista code_tasks_historial (sobre cambios), por tarea en la ficha y general.
// - Fotos: bucket privado "code-tasks", con URLs firmadas de 1 h.
// - En vivo: la base manda un aviso "cambio" por Realtime y la página recarga.
// - Notificaciones de Windows y contador del ícono: sw.js + función code-tasks-push.
import Sortable from './vendor/sortable.js';
import { plano, gruposEmojis, datosDe, emojiExacto, buscarEmojis } from './emojis.js';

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
// Miembros con nombre y foto de Google (code_tasks_personas): [{ email, nombre, avatar }].
let personas = [];
const personaDe = (email) => personas.find((p) => p.email === (email ?? '').toLowerCase());
// Nombre para mostrar; si no es miembro (p. ej. "Claude"), lo que va antes de la @.
const nombreDe = (email) => personaDe(email)?.nombre || corto(email);
const primerNombre = (email) => nombreDe(email).split(/\s+/)[0];
const iniciales = (nombre) => nombre.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

// Foto de la persona (o sus iniciales si no hay o no carga).
function avatar(email) {
  const nombre = nombreDe(email);
  const caja = crear('span', `avatar${(email ?? '').toLowerCase() === yo ? ' yo' : ''}`);
  caja.title = nombre;
  const url = personaDe(email)?.avatar;
  if (url) {
    const img = crear('img');
    img.alt = '';
    img.referrerPolicy = 'no-referrer'; // las fotos de Google fallan con referrer
    img.src = url;
    img.addEventListener('error', () => img.replaceWith(iniciales(nombre)));
    caja.append(img);
  } else {
    caja.textContent = iniciales(nombre);
  }
  return caja;
}

// Los textarea crecen con el texto (descripciones largas sin scroll interno).
function ajustarAltura(el) {
  if (!el.offsetParent) { el.style.height = ''; return; } // oculto: no se puede medir
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + 2}px`;
}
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
    if (vista === 'archivo') await cargarArchivo();
    if (vista === 'historial') await cargarHistorial();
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

    // Abren la ficha vacía (modo borrador) con esta columna elegida: el de arriba la crea primera; el de abajo, última.
    const botonNueva = (arriba) => {
      const b = crear('button', 'nueva', '+ Nueva tarea');
      b.type = 'button';
      b.title = arriba ? 'Queda primera en la columna' : 'Queda última en la columna';
      b.addEventListener('click', () => abrirNueva(c.id, arriba));
      return b;
    };
    sec.append(cabeza, botonNueva(true), ol, botonNueva(false));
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
    punto.title = `Cambió desde que la viste (${nombreDe(t.ultimo_cambio_por)})`;
    li.append(punto);
  }
  // Arriba: puesto en la columna (solo se ve en To Do, ver numerar) y tipo.
  const cabeza = crear('span', 'tarjeta-cabeza');
  const numero = crear('span', 'numero');
  numero.title = 'Prioridad: el orden de la columna';
  cabeza.append(numero, t.tipo === 'bug' ? crear('span', 'etiqueta bug', '🐞 Bug') : crear('span', 'etiqueta task', 'Task'));
  li.append(cabeza, crear('span', 't', t.titulo));
  const pie = crear('span', 'pie');
  const partes = [];
  if (t.n_imagenes) partes.push(`📷 ${t.n_imagenes}`);
  if (t.n_comentarios) partes.push(`💬 ${t.n_comentarios}`);
  pie.append(crear('span', 'meta', partes.join(' · ')));
  const gente = crear('span', 'gente');
  if (t.asignado) {
    const chip = crear('span', 'asignado');
    chip.append(avatar(t.asignado), crear('span', 'nombre', primerNombre(t.asignado)));
    chip.title = chip.firstChild.title = `Asignada a ${nombreDe(t.asignado)}`;
    gente.append(chip);
  }
  if (t.reviewer) {
    const chip = crear('span', 'reviewer', '👁');
    chip.append(avatar(t.reviewer));
    chip.title = chip.lastChild.title = `Reviewer: ${nombreDe(t.reviewer)}`;
    gente.append(chip);
  }
  pie.append(gente);
  li.append(pie);
  return li;
}

// Número de prioridad en To Do (1 = la más importante). Se recalcula al arrastrar.
function numerar() {
  document.querySelectorAll('ol.tarjetas').forEach((ol) => {
    [...ol.children].forEach((li, i) => {
      const n = li.querySelector('.numero');
      if (n) n.textContent = ol.dataset.col === 'todo' ? String(i + 1) : '';
    });
  });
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
  numerar();
}

// Título "(n)", punto en el ícono de la pestaña, contador del ícono de la app y aviso arriba.
function mostrarSinVer() {
  const ids = tareas.filter((t) => t.sin_ver && t.id !== fichaId).map((t) => t.id);
  const n = ids.length;
  document.title = n ? `(${n}) ${TITULO}` : TITULO;
  $('#favicon').href = n ? 'favicon-aviso.png' : 'favicon.png';
  $('#pendientes').hidden = !n;
  $('#btn-visto').hidden = !n;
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

// Marca todas como vistas para mí: sin puntos rojos, sin número en el ícono y sin notificaciones
// pendientes (mostrarSinVer le pasa la lista vacía al service worker, que las cierra).
$('#btn-visto').addEventListener('click', () => ejecutar(() => rpc('code_task_visto_todas')));

// ---------- Vistas: tablero, archivadas e historial general ----------
let vista = 'tablero';
async function verVista(v) {
  vista = v;
  for (const id of ['tablero', 'archivo', 'historial']) $(`#${id}`).hidden = id !== v;
  $('#btn-archivo').textContent = v === 'archivo' ? '← Tablero' : '🗄 Archivadas';
  $('#btn-historial').textContent = v === 'historial' ? '← Tablero' : '🕘 Historial';
  try {
    if (v === 'archivo') await cargarArchivo();
    if (v === 'historial') {
      historial = [];
      await cargarHistorial();
    }
  } catch (e) {
    avisar(e.message);
  }
}
$('#btn-archivo').addEventListener('click', () => verVista(vista === 'archivo' ? 'tablero' : 'archivo'));
$('#btn-historial').addEventListener('click', () => verVista(vista === 'historial' ? 'tablero' : 'historial'));

// ---------- Historial ----------
const POR_PAGINA = 100;
let historial = [];      // el general, del más nuevo al más viejo (solo crece: nunca cambia lo ya cargado)
let hayMasHistorial = false;
const detallesAbiertos = new Set(); // ids con el "antes y después" desplegado (sobrevive a las recargas)

const nombreColumna = (id) => COLUMNAS.find((c) => c.id === id)?.nombre ?? id;
const nombreTipo = (t) => (t === 'bug' ? 'Bug' : 'Task');
const cuantas = (n) => (n === 1 ? 'una foto' : `${n} fotos`);
// Sin dejar medio emoji al final del corte.
const recortar = (s, n) => (s.length > n ? `${s.slice(0, n - 1).replace(/[\uD800-\uDBFF]$/, '').trimEnd()}…` : s);
const fotosQueFaltan = (de, en) => (de ?? []).filter((f) => !(en ?? []).some((x) => x.src === f.src));

// Un cambio -> qué se hizo (frases) y qué se puede desplegar (textos y fotos).
function describir(h) {
  const frases = [];
  const detalles = []; // { titulo, texto } o { titulo, fotos }
  const texto = (titulo, t) => t && detalles.push({ titulo, texto: t });
  const fotos = (titulo, f) => f?.length && detalles.push({ titulo, fotos: f });
  const cambioFotos = ([antes, despues], donde) => {
    const mas = fotosQueFaltan(despues, antes);
    const menos = fotosQueFaltan(antes, despues);
    if (mas.length) frases.push(`agregó ${cuantas(mas.length)}${donde}`);
    if (menos.length) frases.push(`quitó ${cuantas(menos.length)}${donde}`);
    if (!mas.length && !menos.length) frases.push(`reordenó las fotos${donde}`);
    fotos('Agregadas', mas);
    fotos('Quitadas', menos);
  };
  const cambioTexto = ([antes, despues]) => {
    detalles.push({ titulo: 'Antes', texto: antes || '(vacío)' }, { titulo: 'Después', texto: despues || '(vacío)' });
  };
  const c = h.campos ?? {};
  const f = h.fila ?? {};

  if (h.que === 'comentario') {
    if (h.operacion === 'cambio') {
      if (c.texto) { frases.push('editó un comentario'); cambioTexto(c.texto); }
      if (c.imagenes) cambioFotos(c.imagenes, ' en un comentario');
    } else {
      frases.push(h.operacion === 'alta' ? 'comentó' : 'borró un comentario');
      texto('Comentario', f.texto);
      fotos('Fotos', f.imagenes);
    }
    return { frases, detalles };
  }

  if (h.operacion === 'alta') {
    frases.push(`creó la tarea en ${nombreColumna(f.columna)}`);
    texto('Descripción', f.descripcion);
    fotos('Fotos', f.imagenes);
  } else if (h.operacion === 'baja') {
    frases.push('borró la tarea');
    texto('Descripción', f.descripcion);
    fotos('Fotos', f.imagenes);
  } else {
    if (c.titulo) frases.push(`cambió el título de «${c.titulo[0]}» a «${c.titulo[1]}»`);
    if (c.columna) frases.push(`movió la tarea de ${nombreColumna(c.columna[0])} a ${nombreColumna(c.columna[1])}`);
    else if (c.orden) frases.push('cambió la prioridad');
    if (c.descripcion) { frases.push(c.descripcion[0] ? 'cambió la descripción' : 'escribió la descripción'); cambioTexto(c.descripcion); }
    if (c.tipo) frases.push(`cambió el tipo de ${nombreTipo(c.tipo[0])} a ${nombreTipo(c.tipo[1])}`);
    if (c.asignado) frases.push(c.asignado[1] ? `asignó la tarea a ${nombreDe(c.asignado[1])}` : `quitó a ${nombreDe(c.asignado[0])} como asignado`);
    if (c.reviewer) frases.push(c.reviewer[1] ? `puso a ${nombreDe(c.reviewer[1])} como reviewer` : `quitó a ${nombreDe(c.reviewer[0])} como reviewer`);
    if (c.imagenes) cambioFotos(c.imagenes, '');
    if (c.archivada) frases.push(c.archivada[1] ? 'archivó la tarea' : 'restauró la tarea');
  }
  return { frases, detalles };
}

function dibujarDetalle(detalles) {
  const caja = crear('div', 'cambio-detalle');
  for (const x of detalles) {
    const parte = crear('div');
    parte.append(crear('h4', null, x.titulo));
    if (x.fotos) {
      const fotos = crear('div', 'fotos chicas');
      dibujarFotos(fotos, x.fotos, null).catch((e) => fotos.replaceWith(crear('p', 'meta', e.message)));
      parte.append(fotos);
    } else {
      parte.append(crear('p', 'texto', x.texto));
    }
    caja.append(parte);
  }
  return caja;
}

// general: muestra a qué tarea pertenece (y la abre) y solo la hora, porque va agrupado por día.
function filaCambio(h, general) {
  const { frases, detalles } = describir(h);
  const fila = crear('article', 'cambio');
  const cuerpo = crear('div', 'cambio-cuerpo');
  const linea = crear('p', 'cambio-linea');
  linea.append(crear('strong', null, nombreDe(h.quien) || 'Alguien'), ` ${frases.join(', ') || 'hizo un cambio'}`);
  cuerpo.append(linea);

  if (general) {
    const titulo = h.titulo ?? '(tarea borrada)';
    if (h.existe) {
      const abrir = crear('button', 'link', titulo);
      abrir.type = 'button';
      abrir.addEventListener('click', () => abrirFicha(h.task_id));
      cuerpo.append(abrir);
    } else {
      cuerpo.append(crear('span', 'meta', titulo));
    }
  }

  if (detalles.length) {
    const primero = detalles.find((x) => x.texto);
    const resumen = h.campos ? 'Ver el cambio' : primero ? recortar(primero.texto.replace(/\s+/g, ' '), 90) : 'Ver fotos';
    const det = crear('details');
    det.append(crear('summary', null, resumen));
    const desplegar = () => det.children.length < 2 && det.append(dibujarDetalle(detalles));
    if (detallesAbiertos.has(h.id)) { det.open = true; desplegar(); }
    det.addEventListener('toggle', () => {
      if (det.open) { detallesAbiertos.add(h.id); desplegar(); } else detallesAbiertos.delete(h.id);
    });
    cuerpo.append(det);
  }

  const hora = crear('time', null, general ? new Date(h.cuando).toLocaleTimeString(undefined, { timeStyle: 'short' }) : fecha(h.cuando));
  hora.title = fecha(h.cuando);
  fila.append(avatar(h.quien), cuerpo, hora);
  return fila;
}

function nombreDia(iso) {
  const dia = new Date(iso);
  const hoy = new Date();
  const ayer = new Date();
  ayer.setDate(hoy.getDate() - 1);
  if (dia.toDateString() === hoy.toDateString()) return 'Hoy';
  if (dia.toDateString() === ayer.toDateString()) return 'Ayer';
  return dia.toLocaleDateString(undefined, { dateStyle: 'full' });
}

const pedirHistorial = () => supabase.from('code_tasks_historial').select('*').order('id', { ascending: false });

// La primera vez trae la última página; después, solo lo nuevo.
async function cargarHistorial() {
  const lista = historial;
  if (!lista.length) {
    const r = await q(pedirHistorial().limit(POR_PAGINA + 1));
    if (lista !== historial) return; // se volvió a abrir mientras cargaba
    hayMasHistorial = r.length > POR_PAGINA;
    historial = r.slice(0, POR_PAGINA);
  } else {
    const nuevos = await q(pedirHistorial().gt('id', lista[0].id));
    if (lista !== historial || !nuevos.length) return;
    historial = [...nuevos, ...lista];
  }
  dibujarHistorial();
}

function dibujarHistorial() {
  const nodos = [];
  let dia = null;
  for (const h of historial) {
    const d = nombreDia(h.cuando);
    if (d !== dia) nodos.push(crear('h3', 'dia', (dia = d)));
    nodos.push(filaCambio(h, true));
  }
  $('#historial-lista').replaceChildren(...nodos);
  $('#historial-vacio').hidden = historial.length > 0;
  $('#historial-mas').hidden = !hayMasHistorial;
}

$('#historial-mas').addEventListener('click', async () => {
  const boton = $('#historial-mas');
  const lista = historial;
  boton.disabled = true;
  try {
    const r = await q(pedirHistorial().lt('id', lista[lista.length - 1].id).limit(POR_PAGINA + 1));
    if (lista !== historial) return;
    hayMasHistorial = r.length > POR_PAGINA;
    historial = [...lista, ...r.slice(0, POR_PAGINA)];
    dibujarHistorial();
  } catch (e) {
    avisar(e.message);
  } finally {
    boton.disabled = false;
  }
});

// En la ficha: se carga recién al desplegarlo. Se vuelve a dibujar solo si hay algo nuevo.
async function cargarHistorialFicha() {
  const id = fichaId;
  if (!id || !$('#f-historial').open) return;
  const lista = await q(pedirHistorial().eq('task_id', id));
  if (id !== fichaId) return;
  const caja = $('#f-historial-lista');
  const marca = `${id}|${lista[0]?.id}`;
  if (caja.dataset.marca === marca) return;
  caja.dataset.marca = marca;
  caja.replaceChildren(...lista.map((h) => filaCambio(h, false)));
}
$('#f-historial').addEventListener('toggle', () => cargarHistorialFicha().catch((e) => avisarFicha(e.message)));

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
  if (borrador && files.length) {
    // Tarea nueva: se suben ya y se guardan al crearla.
    avisarFicha(files.length === 1 ? 'Subiendo la foto…' : `Subiendo ${files.length} fotos…`);
    try {
      for (const f of files) {
        const n = await subirImagen(f);
        if (!borrador.imagenes.some((i) => i.src === n.src)) borrador.imagenes.push(n);
      }
      await dibujarFotos($('#f-fotos'), borrador.imagenes, quitarFoto);
      avisarFicha('');
    } catch (e) {
      avisarFicha(e.message);
    }
    return;
  }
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
  if (borrador) {
    borrador.imagenes = borrador.imagenes.filter((i) => i.src !== src);
    await dibujarFotos($('#f-fotos'), borrador.imagenes, quitarFoto);
    return;
  }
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
let borrador = null; // { imagenes, arriba } mientras se arma una tarea nueva (todavía no existe en la base)

// Ficha vacía para una tarea nueva: no se guarda nada hasta "Crear".
function abrirNueva(columna, arriba) {
  fichaId = null;
  borrador = { imagenes: [], arriba };
  ficha.classList.add('borrador');
  avisarFicha('');
  $('#f-titulo').value = '';
  $('#f-desc').value = '';
  $('#f-columna').value = columna;
  $('#f-columna').disabled = false;
  $('#f-tipo').value = 'task';
  selAsignado.pintar(null);
  selReviewer.pintar(null);
  $('#f-fotos').replaceChildren();
  if (!ficha.open) ficha.showModal();
  ajustarAltura($('#f-desc'));
  $('#f-titulo').focus();
}

async function crearBorrador() {
  if (!borrador) return;
  const titulo = $('#f-titulo').value.trim();
  if (!titulo) {
    avisarFicha('Falta el título.');
    $('#f-titulo').focus();
    return;
  }
  $('#f-crear').disabled = true;
  let nueva = null;
  await ejecutar(async () => {
    nueva = await rpc('code_task_crear', {
      p_titulo: titulo,
      p_columna: $('#f-columna').value,
      p_descripcion: $('#f-desc').value,
      p_tipo: $('#f-tipo').value,
      p_asignado: selAsignado.valor(),
      p_reviewer: selReviewer.valor(),
      p_imagenes: borrador.imagenes,
      p_al_principio: borrador.arriba,
    });
  }, true);
  $('#f-crear').disabled = false;
  if (nueva?.id) {
    borrador = null;
    ficha.close();
  }
}
$('#f-crear').addEventListener('click', crearBorrador);

// Cerrar (✕, Esc o clic afuera): si es una tarea nueva con algo escrito, pregunta antes de descartarla.
function quiereCerrar() {
  const conAlgo = borrador && ($('#f-titulo').value.trim() || $('#f-desc').value.trim() || borrador.imagenes.length);
  if (conAlgo && !confirm('¿Descartar la tarea nueva?')) return;
  if (edicionConCambios() && !confirm('¿Descartar los cambios del comentario?')) return;
  ficha.close();
}

async function abrirFicha(id) {
  borrador = null;
  ficha.classList.remove('borrador');
  if (fichaId !== id) {
    editando = null;
    $('#f-comentario').value = '';
    ajustarAltura($('#f-comentario'));
    adjuntos = [];
    dibujarAdjuntos();
    avisarFicha('');
    // Lo que ya se sabe por el tablero se muestra al instante (sin valores de la ficha anterior);
    // descripción, fotos y comentarios llegan con refrescarFicha.
    const t = tareas.find((x) => x.id === id);
    $('#f-titulo').value = t?.titulo ?? '';
    $('#f-desc').value = '';
    $('#f-columna').value = t?.columna ?? 'todo';
    $('#f-tipo').value = t?.tipo ?? 'task';
    selAsignado.pintar(t?.asignado);
    selReviewer.pintar(t?.reviewer);
    $('#f-meta').textContent = '';
    $('#f-fotos').replaceChildren();
    $('#f-comentarios').replaceChildren();
    $('#f-historial-lista').replaceChildren();
    delete $('#f-historial-lista').dataset.marca;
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
  borrador = null;
  editando = null;
  ficha.classList.remove('borrador');
  refrescar();
});
ficha.addEventListener('cancel', (e) => {
  e.preventDefault(); // Esc
  quiereCerrar();
});
ficha.addEventListener('click', (e) => {
  if (e.target === ficha) quiereCerrar(); // clic afuera
});
$('#f-cerrar').addEventListener('click', quiereCerrar);

async function refrescarFicha() {
  const id = fichaId;
  const [t, comentarios] = await Promise.all([
    q(supabase.from('code_tasks').select('*').eq('id', id).maybeSingle()),
    q(supabase.from('code_tasks_comentarios').select('*, reacciones:code_tasks_reacciones(email, emoji, creado)').eq('task_id', id).order('creado')),
  ]);
  if (id !== fichaId) return;
  if (!t) {
    cerrarFicha();
    avisar('Esa tarea ya no existe.');
    return;
  }
  if (document.activeElement !== $('#f-titulo')) $('#f-titulo').value = t.titulo;
  if (document.activeElement !== $('#f-desc')) $('#f-desc').value = t.descripcion;
  ajustarAltura($('#f-desc'));
  $('#f-columna').value = t.columna;
  $('#f-columna').disabled = !!t.archivada;
  $('#f-tipo').value = t.tipo;
  selAsignado.pintar(t.asignado);
  selReviewer.pintar(t.reviewer);
  $('#f-meta').textContent =
    `Creada por ${nombreDe(t.creado_por)} · ${fecha(t.creado)}` + (t.archivada ? ` · Archivada ${fecha(t.archivada)}` : '');
  $('#f-archivar').hidden = !!t.archivada;
  $('#f-restaurar').hidden = !t.archivada;
  await dibujarFotos($('#f-fotos'), t.imagenes, quitarFoto);
  await dibujarComentarios(comentarios);
  await cargarHistorialFicha();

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

let comentariosActuales = [];
let editando = null; // edición abierta de un comentario propio (ver editarComentario)

async function dibujarComentarios(lista) {
  comentariosActuales = lista;
  const nodos = [];
  for (const c of lista) {
    const art = crear('article', 'comentario');
    const cabeza = crear('header');
    cabeza.append(avatar(c.autor), crear('strong', null, nombreDe(c.autor)), crear('time', null, fecha(c.creado)));
    if (c.editado) {
      const marca = crear('span', 'editado', '(editado)');
      marca.title = fecha(c.editado);
      cabeza.append(marca);
    }
    const acciones = crear('span', 'acciones');
    acciones.append(botonReaccionar(c));
    if (c.autor?.toLowerCase() === yo) {
      const editar = crear('button', 'link chico', 'Editar');
      editar.type = 'button';
      editar.addEventListener('click', () => editarComentario(c));
      const borrar = crear('button', 'link chico', 'Borrar');
      borrar.type = 'button';
      borrar.addEventListener('click', () => {
        if (confirm('¿Borrar tu comentario?')) {
          ejecutar(() => q(supabase.from('code_tasks_comentarios').delete().eq('id', c.id)), true);
        }
      });
      acciones.append(editar, borrar);
    }
    cabeza.append(acciones);
    art.append(cabeza);
    if (c.texto) {
      const p = crear('p', 'texto');
      p.append(...conMenciones(c.texto));
      art.append(p);
    }
    if (c.imagenes.length) {
      const fotos = crear('div', 'fotos');
      await dibujarFotos(fotos, c.imagenes, null);
      art.append(fotos);
    }
    art.append(barraReacciones(c));
    nodos.push([c.id, art]);
  }
  if (lista !== comentariosActuales) return; // llegó otra recarga mientras se firmaban las fotos

  // Si hay uno en edición, se conserva tal cual está (con el cursor) aunque lleguen cambios de otros.
  if (editando && !lista.some((c) => c.id === editando.id)) editando = null;
  const area = editando?.area;
  const cursor = area && document.activeElement === area ? [area.selectionStart, area.selectionEnd] : null;
  $('#f-comentarios').replaceChildren(...nodos.map(([id, n]) => (id === editando?.id ? editando.nodo : n)));
  if (cursor) {
    area.focus({ preventScroll: true });
    area.setSelectionRange(...cursor);
  }
  // Si se estaba eligiendo una reacción, el selector sigue en el botón nuevo de ese comentario.
  if (eligiendo?.comentario) {
    const boton = $(`.boton-reaccionar[data-comentario="${eligiendo.comentario}"]`);
    if (!boton) return cerrarSelector();
    eligiendo.boton = boton;
    boton.setAttribute('aria-expanded', 'true');
    colocarSelector();
  }
}

// ---------- Menciones con @ ----------
// "@Nombre Apellido", o "@Nombre" si no hay otro igual, sin distinguir mayúsculas ni acentos.
// La misma regla que usa la base para avisar (_code_tasks_mencionados). plano() no cambia el largo.
const primeroDe = (p) => p.nombre.split(' ')[0];
const primeroUnico = (p) => personas.filter((x) => plano(primeroDe(x)) === plano(primeroDe(p))).length === 1;

// El texto en partes para append(), con las menciones resaltadas.
function conMenciones(texto) {
  const formas = new Map(); // forma sin acentos -> persona
  for (const p of personas) {
    formas.set(plano(p.nombre), p);
    if (primeroUnico(p)) formas.set(plano(primeroDe(p)), p);
  }
  if (!formas.size || !texto.includes('@')) return [texto];
  const opciones = [...formas.keys()].sort((a, b) => b.length - a.length).map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const partes = [];
  let desde = 0;
  for (const m of plano(texto).matchAll(new RegExp(`(?<![\\p{L}\\p{N}_.@])@(${opciones.join('|')})(?![\\p{L}\\p{N}_])`, 'gu'))) {
    const persona = formas.get(m[1]);
    const marca = crear('span', `mencion${persona.email === yo ? ' yo' : ''}`, texto.slice(m.index, m.index + m[0].length));
    marca.title = persona.nombre;
    partes.push(texto.slice(desde, m.index), marca);
    desde = m.index + m[0].length;
  }
  return [...partes, texto.slice(desde)];
}

// Dónde está el carácter `pos` de un textarea en la pantalla (con una copia invisible del texto).
function lugarEnPantalla(area, pos) {
  const estilo = getComputedStyle(area);
  const copia = crear('div');
  for (const k of ['font', 'lineHeight', 'letterSpacing', 'padding', 'border', 'boxSizing', 'tabSize']) copia.style[k] = estilo[k];
  Object.assign(copia.style, { position: 'fixed', left: '0', top: '0', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', width: `${area.offsetWidth}px` });
  const marca = crear('span', null, '@');
  copia.append(area.value.slice(0, pos), marca);
  ficha.append(copia);
  const caja = area.getBoundingClientRect();
  const lugar = { x: caja.left + marca.offsetLeft, y: caja.top + marca.offsetTop - area.scrollTop, alto: marca.offsetHeight };
  copia.remove();
  return lugar;
}

// ---------- Sugerencias al escribir: @ para el equipo y : para emojis ----------
// Aparecen al lado del cursor. Se elige con flechas y Enter (o Tab), o con clic.
const listaSugerencias = crear('ul', 'persona-lista sugerencias');
listaSugerencias.setAttribute('role', 'listbox');
listaSugerencias.hidden = true;
ficha.append(listaSugerencias);
let sugerencia = null; // { area, desde, opciones: [{ fila, texto }], i } mientras la lista está abierta

function cerrarSugerencias() {
  sugerencia = null;
  listaSugerencias.hidden = true;
}

// Reemplaza lo que hay entre `desde` y `hasta` como si se escribiera: se puede deshacer con
// Ctrl+Z y la descripción se guarda al salir.
function escribirEn(area, desde, hasta, texto) {
  area.focus({ preventScroll: true });
  area.setSelectionRange(desde, hasta);
  document.execCommand('insertText', false, texto);
}

function personasPara(antes) {
  const m = /(?:^|[^\p{L}\p{N}_.@])@([\p{L}\p{N}]*(?: [\p{L}\p{N}]+)*)$/u.exec(antes);
  if (!m) return null;
  const buscado = plano(m[1]);
  return {
    titulo: 'Mencionar a',
    desde: antes.length - m[1].length - 1,
    opciones: personas
      .filter((p) => p.email !== yo && (plano(p.nombre).startsWith(buscado) || plano(p.nombre).split(' ').some((x) => x.startsWith(buscado))))
      .map((p) => ({ fila: filaPersona(p.email), texto: `@${primeroUnico(p) ? primeroDe(p) : p.nombre} ` })),
  };
}

// Desde la segunda letra, y no después de letras, números u otro ":" (10:30, http:, a::b).
function emojisPara(antes) {
  const m = /(?:^|[^\p{L}\p{N}_:]):([\p{L}\p{N}_+-]{2,})$/u.exec(antes);
  if (!m) return null;
  return {
    titulo: 'Emojis',
    desde: antes.length - m[1].length - 1,
    opciones: buscarEmojis(m[1], 7).map(({ emoji, nombre }) => {
      const fila = crear('span', 'emoji-fila');
      fila.append(crear('span', 'emoji', emoji), `:${nombre}:`);
      return { fila, texto: emoji };
    }),
  };
}

function sugerir(area, conPersonas) {
  const cursor = area.selectionStart;
  const antes = cursor === area.selectionEnd ? area.value.slice(0, cursor) : '';
  const s = (conPersonas && personasPara(antes)) || emojisPara(antes);
  if (!s?.opciones.length) return cerrarSugerencias();
  cerrarSelector();
  sugerencia = { area, desde: s.desde, opciones: s.opciones, i: 0 };
  listaSugerencias.setAttribute('aria-label', s.titulo);
  listaSugerencias.replaceChildren(...s.opciones.map(({ fila }, i) => {
    const li = crear('li');
    li.setAttribute('role', 'option');
    li.append(fila);
    li.addEventListener('mousedown', (e) => e.preventDefault()); // no saca el cursor del texto
    li.addEventListener('click', () => elegirSugerencia(i));
    return li;
  }));
  marcarSugerencia(0);
  listaSugerencias.hidden = false;
  colocar(listaSugerencias, lugarEnPantalla(area, sugerencia.desde));
}

// Pone una ventanita fija debajo de { x, y, alto }, o arriba si no entra.
function colocar(caja, { x, y, alto }) {
  const { offsetWidth: ancho, offsetHeight: largo } = caja;
  const abajo = y + alto + 4;
  caja.style.left = `${Math.max(8, Math.min(x, innerWidth - ancho - 8))}px`;
  caja.style.top = `${Math.max(8, abajo + largo > innerHeight - 8 ? Math.min(y, innerHeight - 8) - largo - 4 : abajo)}px`;
}

function marcarSugerencia(i) {
  sugerencia.i = (i + sugerencia.opciones.length) % sugerencia.opciones.length;
  [...listaSugerencias.children].forEach((li, n) => li.setAttribute('aria-selected', String(n === sugerencia.i)));
  listaSugerencias.children[sugerencia.i].scrollIntoView({ block: 'nearest' });
}

function elegirSugerencia(i) {
  const { area, desde, opciones } = sugerencia;
  escribirEn(area, desde, area.selectionStart, opciones[i].texto);
  cerrarSugerencias();
}

function permitirSugerencias(area, conPersonas = true) {
  area.addEventListener('input', (e) => {
    // ":fuego:" completo se cambia solo.
    const cursor = area.selectionStart;
    const m = e.data?.endsWith(':') && /(?:^|[^\p{L}\p{N}_:]):([\p{L}\p{N}_+-]{2,}):$/u.exec(area.value.slice(0, cursor));
    const hallado = m && emojiExacto(m[1]);
    if (hallado) escribirEn(area, cursor - m[1].length - 2, cursor, hallado.emoji);
    else sugerir(area, conPersonas);
  });
  area.addEventListener('click', () => sugerir(area, conPersonas));
  area.addEventListener('blur', cerrarSugerencias);
  area.addEventListener('keydown', (e) => {
    if (!sugerencia || e.isComposing || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowDown') marcarSugerencia(sugerencia.i + 1);
    else if (e.key === 'ArrowUp') marcarSugerencia(sugerencia.i - 1);
    else if (e.key === 'Enter' || e.key === 'Tab') elegirSugerencia(sugerencia.i);
    else if (e.key === 'Escape') cerrarSugerencias(); // cierra la lista, no la ficha ni la edición
    else {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) cerrarSugerencias();
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  });
}

// ---------- Selector de emojis (botón 😀) ----------
const selector = crear('div', 'selector-emojis');
selector.setAttribute('role', 'dialog');
selector.setAttribute('aria-label', 'Elegir un emoji');
selector.hidden = true;
const buscador = crear('input');
Object.assign(buscador, { type: 'search', placeholder: 'Buscar emoji', autocomplete: 'off' });
buscador.setAttribute('aria-label', 'Buscar emoji');
const grilla = crear('div', 'emojis-grilla');
selector.append(buscador, grilla);
ficha.append(selector);
// Mientras está abierto: { boton, area } para escribir en un texto, o { boton, comentario } para reaccionar.
let eligiendo = null;

// Los últimos usados en esta computadora; al principio, los más comunes.
const RECIENTES = 'code-tasks-emojis';
function recientes() {
  try {
    const r = JSON.parse(localStorage.getItem(RECIENTES));
    if (Array.isArray(r) && r.length) return r;
  } catch { /* sin almacenamiento o dañado: los comunes */ }
  return ['👍', '✅', '👀', '🔥', '🎉', '😂', '❤️', '🙏'];
}
function recordarEmoji(emoji) {
  try {
    localStorage.setItem(RECIENTES, JSON.stringify([emoji, ...recientes().filter((x) => x !== emoji)].slice(0, 16)));
  } catch { /* sin almacenamiento: no se recuerdan */ }
}

function dibujarEmojis() {
  const buscado = buscador.value.trim();
  const grupos = buscado
    ? [{ grupo: 'Resultados', emojis: buscarEmojis(buscado) }]
    : [{ grupo: 'Recientes', emojis: recientes().map(datosDe).filter(Boolean) }, ...gruposEmojis];
  grilla.replaceChildren(...grupos.flatMap(({ grupo, emojis }) => {
    const caja = crear('div', 'emojis-grupo');
    caja.append(...emojis.map(({ emoji, nombre }) => {
      const b = crear('button', 'emoji', emoji);
      b.type = 'button';
      b.title = `:${nombre}:`;
      b.setAttribute('aria-label', nombre.replaceAll('_', ' '));
      return b;
    }));
    return [crear('h4', null, emojis.length ? grupo : 'No hay emojis con ese nombre'), caja];
  }));
  grilla.scrollTop = 0;
}

function abrirSelector(destino) {
  cerrarSugerencias();
  cerrarSelector();
  eligiendo = destino;
  destino.boton.setAttribute('aria-expanded', 'true');
  destino.area?.focus({ preventScroll: true });
  buscador.value = '';
  selector.hidden = false;
  dibujarEmojis();
  colocarSelector();
  if (!destino.area) buscador.focus({ preventScroll: true });
}
function colocarSelector() {
  const r = eligiendo.boton.getBoundingClientRect();
  colocar(selector, { x: r.left, y: r.top, alto: r.height });
}
function cerrarSelector() {
  if (!eligiendo) return;
  eligiendo.boton.setAttribute('aria-expanded', 'false');
  eligiendo = null;
  selector.hidden = true;
}
function ponerEmoji(emoji, seguir) {
  const { area, comentario } = eligiendo;
  recordarEmoji(emoji);
  if (comentario) {
    const c = comentariosActuales.find((x) => x.id === comentario);
    if (c && !miReaccion(c, emoji)) reaccionar(c, emoji); // elegir una que ya puse no la saca
  } else {
    escribirEn(area, area.selectionStart, area.selectionEnd, emoji);
  }
  if (!seguir) cerrarSelector();
}

function botonEmoji(area) {
  const b = crear('button', 'extra boton-emoji', '😀');
  b.type = 'button';
  b.title = 'Poner un emoji. También se puede escribir : y el nombre, por ejemplo :fuego';
  b.setAttribute('aria-label', 'Poner un emoji');
  b.setAttribute('aria-expanded', 'false');
  b.addEventListener('mousedown', (e) => e.preventDefault()); // no saca el cursor del texto
  b.addEventListener('click', () => (eligiendo?.boton === b ? cerrarSelector() : abrirSelector({ boton: b, area })));
  return b;
}

buscador.addEventListener('input', dibujarEmojis);
buscador.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const primero = grilla.querySelector('button');
  if (primero) ponerEmoji(primero.textContent, e.shiftKey);
});
selector.addEventListener('mousedown', (e) => { if (e.target !== buscador) e.preventDefault(); });
grilla.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) ponerEmoji(b.textContent, e.shiftKey); // con Shift se pueden poner varios
});
ficha.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !eligiendo) return;
  e.preventDefault(); // cierra el selector, no la ficha ni la edición
  e.stopPropagation();
  const { area, boton } = eligiendo;
  cerrarSelector();
  (area ?? boton).focus({ preventScroll: true });
}, true);
document.addEventListener('pointerdown', (e) => {
  if (eligiendo && ![selector, eligiendo.boton, eligiendo.area].some((n) => n?.contains(e.target))) cerrarSelector();
}, true);

permitirSugerencias($('#f-comentario'));
permitirSugerencias($('#f-desc'));
permitirSugerencias($('#f-titulo'), false);
$('#f-titulo').after(botonEmoji($('#f-titulo')));
$('#f-desc').after(botonEmoji($('#f-desc')));
$('#f-adjuntar').closest('label').after(botonEmoji($('#f-comentario')));
ficha.addEventListener('scroll', (e) => {
  if (e.target !== listaSugerencias) cerrarSugerencias();
  if (eligiendo && !selector.contains(e.target)) colocarSelector();
}, true);
ficha.addEventListener('close', () => {
  cerrarSugerencias();
  cerrarSelector();
});

// ---------- Reacciones a los comentarios ----------
// Una fila por persona y emoji en code_tasks_reacciones. No avisan a nadie; se ven en vivo.
const miReaccion = (c, emoji) => (c.reacciones ?? []).some((r) => r.email === yo && r.emoji === emoji);

function botonReaccionar(c) {
  const b = crear('button', 'boton-reaccionar', '😀');
  b.type = 'button';
  b.title = 'Reaccionar con un emoji';
  b.setAttribute('aria-label', 'Reaccionar con un emoji');
  b.setAttribute('aria-expanded', 'false');
  b.dataset.comentario = c.id;
  b.addEventListener('click', () => (eligiendo?.boton === b ? cerrarSelector() : abrirSelector({ boton: b, comentario: c.id })));
  return b;
}

// Un botón por emoji, en el orden en que aparecieron, con cuántos lo pusieron. Tocarlo pone o saca el mío.
function barraReacciones(c) {
  const barra = crear('div', 'reacciones');
  barra.dataset.reacciones = c.id;
  const porEmoji = new Map();
  for (const r of [...(c.reacciones ?? [])].sort((a, b) => new Date(a.creado) - new Date(b.creado))) {
    porEmoji.set(r.emoji, [...(porEmoji.get(r.emoji) ?? []), r.email]);
  }
  for (const [emoji, quienes] of porEmoji) {
    const b = crear('button', 'reaccion');
    b.type = 'button';
    b.append(crear('span', 'emoji', emoji), String(quienes.length));
    b.title = quienes.map((e) => (e === yo ? 'Tú' : nombreDe(e))).join(', ');
    b.setAttribute('aria-pressed', String(quienes.includes(yo)));
    b.addEventListener('click', () => reaccionar(c, emoji));
    barra.append(b);
  }
  return barra;
}

// Se ve al instante y después se guarda, de a una para que dos toques seguidos no se crucen.
// Si falla, ejecutar muestra el error y vuelve a cargar lo que hay en la base.
let colaReacciones = Promise.resolve();
function reaccionar(c, emoji) {
  const sacar = miReaccion(c, emoji);
  c.reacciones = sacar
    ? c.reacciones.filter((r) => r.email !== yo || r.emoji !== emoji)
    : [...(c.reacciones ?? []), { email: yo, emoji, creado: new Date().toISOString() }];
  $(`[data-reacciones="${c.id}"]`)?.replaceWith(barraReacciones(c));
  const tabla = () => supabase.from('code_tasks_reacciones');
  const pedido = colaReacciones.then(() => q(sacar
    ? tabla().delete().eq('comentario_id', c.id).eq('email', yo).eq('emoji', emoji)
    : tabla().upsert({ comentario_id: c.id, email: yo, emoji }, { ignoreDuplicates: true })));
  colaReacciones = pedido.catch(() => {});
  ejecutar(() => pedido, true);
}

// ---------- Editar un comentario propio ----------
const mismasFotos = (a, b) => a.length === b.length && a.every((f, i) => f.src && f.src === b[i].src);
const edicionConCambios = () =>
  !!editando && (editando.area.value.trim() !== editando.original.texto || !mismasFotos(editando.fotos, editando.original.imagenes));

function cancelarEdicion() {
  if (edicionConCambios() && !confirm('¿Descartar los cambios del comentario?')) return false;
  editando = null;
  avisarFicha('');
  dibujarComentarios(comentariosActuales);
  return true;
}

function editarComentario(c) {
  if (editando && !cancelarEdicion()) return;
  const nodo = crear('article', 'comentario editando redactar');
  const cabeza = crear('header');
  cabeza.append(avatar(c.autor), crear('strong', null, nombreDe(c.autor)), crear('time', null, fecha(c.creado)));

  const area = crear('textarea');
  area.value = c.texto;
  area.title = 'Ctrl+Enter para guardar, Esc para cancelar. Se pueden pegar o arrastrar fotos';
  area.setAttribute('aria-label', 'Editar comentario');
  area.addEventListener('input', () => ajustarAltura(area));
  permitirSugerencias(area);

  const adjuntar = crear('label', 'extra', '📷');
  adjuntar.title = 'Adjuntar fotos al comentario';
  const archivo = crear('input');
  Object.assign(archivo, { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  archivo.addEventListener('change', () => {
    sumarFotosEdicion(archivosDe(archivo.files));
    archivo.value = '';
  });
  adjuntar.append(archivo);

  const cancelar = crear('button', 'extra', 'Cancelar');
  cancelar.type = 'button';
  cancelar.addEventListener('click', cancelarEdicion);
  const guardar = crear('button', 'primario', 'Guardar');
  guardar.type = 'button';
  guardar.addEventListener('click', guardarEdicion);
  const botones = crear('span', 'botones');
  botones.append(cancelar, guardar);
  const pie = crear('div', 'redactar-pie');
  const herramientas = crear('span', 'botones');
  herramientas.append(adjuntar, botonEmoji(area));
  pie.append(herramientas, botones);
  const cajaFotos = crear('div', 'fotos chicas');
  nodo.append(cabeza, area, cajaFotos, pie);

  nodo.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault(); // cancela la edición, no cierra la ficha
      e.stopPropagation();
      cancelarEdicion();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      guardarEdicion();
    }
  });

  // fotos: las que ya tenía ({ src }) y las nuevas (File), que se suben al guardar.
  editando = { id: c.id, original: c, nodo, area, cajaFotos, guardar, fotos: [...c.imagenes] };
  dibujarFotosEdicion();
  dibujarComentarios(comentariosActuales).then(() => {
    if (editando?.nodo !== nodo) return;
    ajustarAltura(area);
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
  });
}

function sumarFotosEdicion(files) {
  if (!editando || !files.length) return;
  editando.fotos.push(...files);
  dibujarFotosEdicion();
}

async function dibujarFotosEdicion() {
  const ed = editando;
  const fotos = [...ed.fotos];
  const subidas = fotos.filter((f) => f.src);
  const urls = new Map((await firmar(subidas.map((f) => f.src)).catch(() => [])).map((u, i) => [subidas[i].src, u]));
  if (fotos.length !== ed.fotos.length || fotos.some((f, i) => f !== ed.fotos[i])) return; // cambió mientras tanto
  ed.cajaFotos.replaceChildren(
    ...fotos.map((f) => {
      const fig = crear('figure', 'foto');
      const im = crear('img');
      im.alt = '';
      im.src = f.src ? (urls.get(f.src) ?? '') : URL.createObjectURL(f);
      if (!f.src) im.onload = () => URL.revokeObjectURL(im.src);
      const b = crear('button', 'quitar', '✕');
      b.type = 'button';
      b.title = 'Quitar';
      b.addEventListener('click', () => {
        ed.fotos = ed.fotos.filter((x) => x !== f);
        if (editando === ed) dibujarFotosEdicion();
      });
      fig.append(im, b);
      return fig;
    }),
  );
}

async function guardarEdicion() {
  const ed = editando;
  if (!ed || ed.guardar.disabled) return;
  const texto = ed.area.value.trim();
  if (!texto && !ed.fotos.length) {
    avisarFicha('El comentario no puede quedar vacío.');
    return;
  }
  if (!edicionConCambios()) {
    cancelarEdicion();
    return;
  }
  ed.guardar.disabled = true;
  await ejecutar(async () => {
    const imagenes = [];
    for (const f of ed.fotos) imagenes.push(f.src ? f : await subirImagen(f));
    await rpc('code_task_comentario_editar', { p_id: ed.id, p_texto: texto, p_imagenes: imagenes });
    if (editando === ed) editando = null;
  }, true);
  ed.guardar.disabled = false;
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
  if (editando && destino?.closest('.comentario.editando')) {
    sumarFotosEdicion(files);
  } else if (destino?.closest('#f-redactar')) {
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

// En una tarea nueva: Enter en el título o Ctrl+Enter en la descripción la crean.
$('#f-titulo').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && borrador) { e.preventDefault(); crearBorrador(); }
});
$('#f-desc').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && borrador) { e.preventDefault(); crearBorrador(); }
});

$('#f-titulo').addEventListener('change', () => {
  if (borrador) return;
  const titulo = $('#f-titulo').value.trim();
  const id = fichaId;
  if (!titulo) return refrescarFicha();
  ejecutar(() => rpc('code_task_editar', { p_id: id, p_titulo: titulo }), true);
});
$('#f-desc').addEventListener('change', () => {
  if (borrador) return;
  const id = fichaId;
  ejecutar(() => rpc('code_task_editar', { p_id: id, p_descripcion: $('#f-desc').value }), true);
});
$('#f-desc').addEventListener('input', () => ajustarAltura($('#f-desc')));
$('#f-comentario').addEventListener('input', () => ajustarAltura($('#f-comentario')));

$('#f-tipo').addEventListener('change', () => {
  if (borrador) return;
  const id = fichaId;
  ejecutar(() => rpc('code_task_editar', { p_id: id, p_tipo: $('#f-tipo').value }), true);
});

// ---------- Selectores de persona: asignado y reviewer (con fotos: un <select> no puede mostrarlas) ----------
function filaPersona(email) {
  const fila = crear('span', 'persona');
  if (email) fila.append(avatar(email), crear('span', null, email === yo ? `${nombreDe(email)} (yo)` : nombreDe(email)));
  else fila.append(crear('span', 'avatar nadie', '–'), crear('span', null, 'Nadie'));
  return fila;
}

// guardar(id, email): se llama al elegir en una tarea existente; en una nueva se guarda al crear.
function selectorPersona(caja, etiqueta, guardar) {
  let actual = null;
  const boton = crear('button', 'persona-boton');
  boton.type = 'button';
  boton.setAttribute('aria-haspopup', 'listbox');
  const lista = crear('ul', 'persona-lista');
  lista.setAttribute('role', 'listbox');
  lista.setAttribute('aria-label', etiqueta);
  lista.hidden = true;
  caja.append(boton, lista);

  const cerrar = () => (lista.hidden = true);
  function pintar(email) {
    actual = email ?? null;
    boton.setAttribute('aria-label', `${etiqueta}: ${actual ? nombreDe(actual) : 'Nadie'}`);
    boton.replaceChildren(filaPersona(actual), crear('span', 'flecha', '▾'));
  }
  function abrir() {
    const emails = [null, ...personas.map((p) => p.email)];
    if (actual && !emails.includes(actual)) emails.push(actual); // ya no es miembro
    lista.replaceChildren(
      ...emails.map((email) => {
        const li = crear('li');
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', String(email === actual));
        li.tabIndex = 0;
        li.append(filaPersona(email));
        const elegir = () => {
          cerrar();
          if (email === actual) return;
          const id = fichaId;
          pintar(email);
          if (borrador) return;
          ejecutar(() => guardar(id, email), true);
        };
        li.addEventListener('click', elegir);
        li.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); elegir(); }
          if (e.key === 'ArrowDown') { e.preventDefault(); li.nextElementSibling?.focus(); }
          if (e.key === 'ArrowUp') { e.preventDefault(); (li.previousElementSibling ?? boton).focus(); }
        });
        return li;
      }),
    );
    lista.hidden = false;
    (lista.querySelector('[aria-selected="true"]') ?? lista.firstElementChild)?.focus();
  }

  boton.addEventListener('click', () => (lista.hidden ? abrir() : cerrar()));
  caja.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !lista.hidden) {
      e.preventDefault(); // cierra la lista, no la ficha
      e.stopPropagation();
      cerrar();
      boton.focus();
    }
  });
  document.addEventListener('click', (e) => {
    if (!caja.contains(e.target)) cerrar();
  });
  ficha.addEventListener('close', cerrar);
  return { pintar, valor: () => actual };
}

const selAsignado = selectorPersona($('#f-asignado'), 'Asignada a',
  (id, email) => rpc('code_task_asignar', { p_id: id, p_asignado: email }));
const selReviewer = selectorPersona($('#f-reviewer'), 'Reviewer',
  (id, email) => rpc('code_task_reviewer', { p_id: id, p_reviewer: email }));

$('#f-columna').addEventListener('change', () => {
  if (borrador) return;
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

// ---------- Modo producer: enterarse de todo ----------
// Es de cada persona (no del navegador): una fila en code_tasks_producers = prendido.
// Lo aplica la base al decidir a quién le toca cada cambio.
async function prepararProducer() {
  const boton = $('#btn-producer');
  let activo = (await q(supabase.from('code_tasks_producers').select('email').eq('email', yo))).length > 0;
  const pintar = () => {
    boton.setAttribute('aria-pressed', String(activo));
    boton.title = activo
      ? 'Prendido: te llegan los cambios de todas las tareas. Toca para recibir solo lo que te toca'
      : 'Apagado: te llega solo lo que te toca. Toca para recibir los cambios de todas las tareas';
    boton.hidden = false;
  };
  pintar();
  boton.addEventListener('click', () => ejecutar(async () => {
    const tabla = supabase.from('code_tasks_producers');
    await q(activo ? tabla.delete().eq('email', yo) : tabla.upsert({ email: yo }, { ignoreDuplicates: true }));
    activo = !activo;
    pintar();
  }));
}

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
      : 'Recibir una notificación de Windows cuando cambie una tarea tuya, te toque revisar una o alguien te mencione con @';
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
  personas = await rpc('code_tasks_personas');

  armarTablero();
  supabase.channel('code-tasks').on('broadcast', { event: 'cambio' }, refrescar).subscribe();
  await cargarTablero();
  avisar('');
  prepararProducer().catch((e) => console.error('producer', e));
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
