# Prioridades

Lista de prioridades del equipo de Bros Fight Fire. El orden es la prioridad: arriba es lo más importante.

- En el portal: <https://bff.elissirgames.com/prioridades/> (login con Google, como el roadmap).
- Dentro de Discord: como Activity, desde el lanzador de apps de un canal del servidor del equipo.

Las dos usan la misma lista y se actualizan en vivo.

## Cómo está armado

| Pieza | Dónde |
|---|---|
| Página (sin compilación) | `index.html`, `app.js`, `styles.css` en este repo, publicado con GitHub Pages |
| Librerías | `vendor/`: Supabase, el SDK de Discord y SortableJS, en copias locales porque dentro de Discord no se puede cargar nada de afuera |
| Datos | tabla `prioridades` de Supabase ("Time Tracker"). Se escribe con las funciones `prioridad_agregar`, `prioridad_mover`, `prioridad_completar` y `prioridad_borrar` |
| Login dentro de Discord | función `prioridades-discord` de Supabase: solo entran miembros del servidor del equipo |
| Avisos al canal | trigger `prioridades_avisar`: publica en el webhook guardado en `secretos` (`discord-webhook`) al agregar, completar o subir algo al puesto #1 |

## App instalable y notificaciones de Windows

- Chrome y Edge la pueden **instalar** (botón "⬇ Instalar" o el ícono de la barra de direcciones): queda con ícono propio en la barra de tareas.
- **🔔 Activar avisos** suscribe el navegador (tabla `prioridades_suscripciones`). Cuando otra persona agrega, completa o sube algo al #1,
  el trigger `prioridades_avisar` llama a la función `prioridades-push`, que manda una notificación de Windows aunque la página esté cerrada.
- `sw.js` muestra la notificación y pone el contador en el ícono de la app instalada. Con la pestaña abierta en segundo plano,
  además el título dice "(n)" y el ícono de la pestaña lleva un punto rojo. Todo se limpia al mirar la lista.
- Las claves de Web Push están en `secretos` (`vapid-publica`, `vapid-privada`, `push-interno`). Las generó la propia base y la función.
- Íconos: `icono-192.png`, `icono-512.png`, `icono-maskable-512.png`, `favicon.png` y `favicon-aviso.png`.

## App de Discord (Developer Portal)

- Client ID `1583872349730504726`. El secreto está en Supabase > Edge Functions > Secrets (`DISCORD_CLIENT_SECRET`).
- Mapeos de URL de la Activity: `/` → `bff.elissirgames.com/prioridades` y `/supabase` → `toxjxdbpmonzejdkcabt.supabase.co`.
