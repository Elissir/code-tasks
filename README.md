# Code Tasks

Tablero de tareas de código del equipo de Bros Fight Fire: <https://bff.elissirgames.com/code-tasks/> (login con Google, como el roadmap).

- Cuatro columnas: **To Do**, **Doing**, **To Review** y **Done**. Se arrastra para ordenar (arriba = más importante; en To Do se ve el número de prioridad) y entre columnas para cambiar el estado. "+ Nueva tarea" abre una ficha vacía (título, descripción, tipo, asignado, reviewer, fotos) y se crea con "Crear" o Enter en el título.
- Cada tarea es **task** o **bug** (🐞) y puede tener a alguien **asignado** y un **reviewer** (se ven en la tarjeta con su foto de Google; el reviewer, con un 👁).
- Cada tarea tiene una ficha con descripción, **fotos** (subir, pegar con Ctrl+V o arrastrar) y **comentarios** (también con fotos).
- **Archivar** la saca del tablero sin borrarla; desde "Archivadas" se puede restaurar.
- **Historial:** cada ficha tiene el suyo (desplegar "Historial") y el botón 🕘 Historial muestra todos los cambios del tablero juntos, con el antes y después de los textos y las fotos agregadas o quitadas.
- **Sin ver:** una tarjeta con punto rojo cambió (nueva, de columna, editada, con fotos o comentarios nuevos) desde la última vez que *tú* la abriste. Se guarda en el servidor: sigue marcada aunque cierres la app, hasta que abras esa tarea.
- **App instalable y notificaciones de Windows:** "⬇ Instalar" la deja con ícono propio en la barra de tareas; "🔔 Activar avisos" manda una notificación cuando otra persona cambia una tarea (la crea, la mueve de columna, edita el título, la descripción, el tipo, el asignado o el reviewer, agrega o quita fotos, comenta, la archiva o la restaura), aunque la app esté cerrada. Los cambios seguidos se juntan (se espera a que pasen 10 segundos sin cambios): hasta 5 llegan por separado y con más de 5 llega un solo resumen. El número sobre el ícono = tareas sin ver (Windows solo lo dibuja con la ventana abierta o minimizada).

## Cómo está armado

| Pieza | Dónde |
|---|---|
| Página (sin compilación) | `index.html`, `app.js`, `styles.css` en este repo, publicado con GitHub Pages |
| Login | `/sesion.js` del portal (Google + Supabase; entra quien esté en `miembros`) |
| Arrastre | `vendor/sortable.js` (SortableJS, copia local) |
| Datos | Supabase "Time Tracker": `code_tasks`, `code_tasks_comentarios`, `code_tasks_actividad`, `code_tasks_vistas` y la vista `code_tasks_tablero` (con `sin_ver`). Se escribe con las funciones `code_task_*` (ver la guía `leeme` de la base) |
| Fotos | bucket privado `code-tasks` de Storage (`img/<hash>.<ext>`) |
| En vivo | los triggers mandan un aviso Realtime `cambio` en el canal `code-tasks` y la página recarga |
| Notificaciones | `sw.js` + función `code-tasks-push`, que vacía la cola `code_tasks_avisos`; suscripciones en `code_tasks_suscripciones`; claves en `secretos` (`vapid-publica`, `vapid-privada`, `push-interno`) |
| Íconos | `icono-192.png`, `icono-512.png`, `icono-maskable-512.png`, `favicon.png` y `favicon-aviso.png` |

Antes se llamaba "Prioridades" (`/prioridades/`, que ahora reenvía acá).
