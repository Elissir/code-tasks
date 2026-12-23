// Emojis del selector 😀 y del atajo con ":" (":fuego" o ":fire").
// Cada línea: emoji, nombre que se muestra y otras palabras para encontrarlo (español y los
// nombres de Discord). Para sumar uno, agregar una línea. No poner banderas de países: Windows
// las muestra como dos letras.
const GRUPOS = {
  Caras: `
😀 sonrisa feliz grinning
😃 contento feliz smiley
😄 alegre feliz smile
😁 sonriente dientes grin
😆 carcajada risa laughing
😅 alivio risa sudor sweat_smile
😂 risa llorar_de_risa joy lol
🤣 me_meo risa rofl
🙂 sonrisa_leve slight_smile
🙃 al_revés ironía upside_down
😉 guiño wink
😊 tierno sonrojado blush
😇 ángel santo innocent
🥰 enamorado amor smiling_hearts
😍 ojos_de_corazón amor heart_eyes
🤩 fascinado estrellas star_struck
😘 beso kissing_heart
😋 rico yum
😛 lengua stuck_out_tongue
😜 lengua_guiño broma stuck_out_tongue_wink
🤪 loco zany
🤑 cara_de_dinero plata money_mouth
🤗 abrazo hug
🤭 ups risita hand_over_mouth
🤫 silencio shh shushing
🤔 pensando duda hmm thinking
🫡 a_la_orden saludo_militar salute
🤨 sospecha ceja raised_eyebrow
😐 neutral neutral_face
😑 sin_expresión expressionless
😶 sin_palabras no_mouth
😏 pícaro smirk
😒 molesto unamused
🙄 ojos_en_blanco rolling_eyes
😬 incómodo mueca grimacing
😌 aliviado tranquilo relieved
😔 pensativo triste pensive
😴 dormido sueño sleeping
🤤 babeando drooling
😷 barbijo enfermo mask
🤒 fiebre enfermo thermometer_face
🤢 asco nauseated
🤮 vómito vomiting
🤧 estornudo sneezing
🥵 calor hot_face
🥶 frío cold_face
😵 mareado dizzy_face
🤯 cabeza_explotada mente mind_blown exploding_head
🤠 vaquero cowboy
🥳 fiesta festejo partying
😎 canchero lentes sunglasses
🤓 nerd
🧐 monóculo revisar monocle
😕 confundido confused
😟 preocupado worried
😮 sorpresa open_mouth
😲 asombrado sorpresa astonished
😳 vergüenza flushed
🥺 por_favor ruego pleading
😢 triste lágrima cry
😭 llanto llorar sob
😱 grito miedo scream
😨 miedo fearful
😰 ansiedad sudor cold_sweat
😓 cansado sudor sweat
😩 agotado weary
😫 harto cansado tired_face
🥱 bostezo sueño yawning
😤 resoplido triumph
😡 enojado furia rage
😠 enfadado enojado angry
🤬 insulto puteada cursing
😈 diablito smiling_imp
💀 calavera muerto skull
💩 caca poop
🤡 payaso clown
👻 fantasma ghost
👽 extraterrestre alien
🤖 robot bot
🙈 no_veo mono see_no_evil
🙉 no_oigo mono hear_no_evil
🙊 no_hablo mono speak_no_evil`,
  'Manos y gente': `
👍 pulgar_arriba bien sí thumbsup +1
👎 pulgar_abajo mal no thumbsdown -1
👌 perfecto ok ok_hand
🤌 qué_querés italiano pinched_fingers
🤏 poquito pinching
✌️ paz victoria v
🤞 dedos_cruzados suerte crossed_fingers
🤟 te_quiero love_you
🤘 rock metal
🤙 llamame call_me
👈 izquierda point_left
👉 derecha point_right
👆 arriba point_up
👇 abajo point_down
☝️ uno atención point_up_2
✋ alto mano raised_hand
👋 hola saludo chau wave
👏 aplauso bravo clap
🙌 manos_arriba festejo raised_hands
🤝 trato acuerdo handshake
🙏 gracias por_favor rezar pray
✊ puño fist
👊 puñetazo choque punch
💪 fuerza músculo muscle
✍️ escribiendo anotar writing_hand
👀 ojos mirando viendo eyes
👁️ ojo eye
🧠 cerebro idea brain
🤷 ni_idea no_sé shrug
🤦 no_puede_ser facepalm
🙋 yo levanto_la_mano raising_hand
🙅 de_ninguna_manera no no_good
🙆 dale ok_woman
👨‍💻 programador código technologist
👩‍💻 programadora código technologist
👨‍🎨 artista arte artist
👩‍🎨 artista_mujer arte artist
👨‍🚒 bombero firefighter
👩‍🚒 bombera firefighter
🧑‍🚒 bomberos firefighter
👷 obrero trabajando construction_worker
🕵️ detective investigar
🥷 ninja
🧙 mago mage
🧟 zombi zombie
🏃 corriendo apuro runner
🚶 caminando walking
💃 bailando baile dancer
👥 equipo gente busts`,
  'Bomberos y juego': `
🔥 fuego fire
🚒 camión_de_bomberos fire_engine
🧯 matafuegos extintor extinguisher
🚨 sirena alerta urgente rotating_light
💧 gota agua droplet
💦 salpicadura agua sweat_drops
🌊 ola agua ocean
💨 viento humo dash
💥 explosión choque boom
🧨 petardo dinamita firecracker
💣 bomba bomb
🪓 hacha axe
🪜 escalera ladder
🚪 puerta door
🪟 ventana window
🏠 casa house
🏢 edificio office
🏫 escuela school
🏥 hospital
🚑 ambulancia ambulance
🚁 helicóptero helicopter
🎮 videojuego joystick juego video_game
🕹️ arcade joystick
👾 marcianito alien space_invader
🎲 dado dice game_die
🎯 objetivo blanco dart
🏆 trofeo premio trophy
🥇 oro primero first_place
🥈 plata segundo second_place
🥉 bronce tercero third_place
🏁 meta final checkered_flag
🚩 bandera red_flag flag
⚔️ espadas pelea crossed_swords
🛡️ escudo shield
👑 corona crown
💎 diamante gem
🗺️ mapa nivel map
🧱 ladrillo pared bricks`,
  Trabajo: `
✅ hecho listo tilde check white_check_mark
☑️ marcado ballot_box_with_check
✔️ tilde_simple heavy_check_mark
❌ cruz error no x
⛔ prohibido no_entry
🚫 no_permitido prohibido no_entry_sign
⚠️ cuidado atención warning
❗ importante exclamación exclamation
❓ pregunta duda question
⁉️ qué interrobang
💯 cien perfecto 100
🐞 bug bicho lady_beetle
🐛 oruga bug
🔧 llave arreglar fix wrench
🔨 martillo hammer
🛠️ herramientas arreglar tools
⚙️ engranaje configuración gear
🔩 tornillo nut_and_bolt
🧪 prueba test test_tube
🔬 microscopio microscope
🔍 buscar lupa mag
💡 idea lamparita bulb
📌 fijado chinche pushpin
📍 ubicación round_pushpin
📎 clip adjunto paperclip
🔗 enlace link
📝 nota anotar memo
📋 lista portapapeles clipboard
📅 fecha calendario calendar date
⏰ alarma tiempo alarm_clock
⏳ esperando tiempo hourglass
⌛ tiempo_terminado hourglass_done
🕐 reloj hora clock1
📈 sube gráfico chart_up
📉 baja gráfico chart_down
📊 gráfico barras bar_chart
📁 carpeta folder
📦 paquete build package
🚀 lanzamiento cohete rocket
🚧 en_obra trabajando construction
🔒 bloqueado candado lock
🔓 desbloqueado unlock
🔑 clave llave key
🗑️ basura borrar wastebasket
♻️ reciclar refactor recycle
🔄 actualizar repetir arrows_counterclockwise
➕ más agregar heavy_plus_sign
➖ menos quitar heavy_minus_sign
➡️ flecha_derecha arrow_right
⬅️ flecha_izquierda arrow_left
⬆️ flecha_arriba arrow_up
⬇️ flecha_abajo arrow_down
🔴 rojo red_circle
🟠 naranja orange_circle
🟡 amarillo yellow_circle
🟢 verde green_circle
🔵 azul blue_circle
🟣 violeta purple_circle
⚫ negro black_circle
⚪ blanco white_circle
💻 computadora laptop computer
🖥️ monitor pantalla desktop
🖱️ mouse ratón
⌨️ teclado keyboard
📱 celular mobile_phone
🎨 arte paleta art
🖌️ pincel paintbrush
📷 foto cámara camera
🎬 claqueta producer clapper
🎥 video cámara_de_cine movie_camera
🎵 música nota_musical musical_note
🎧 auriculares sonido headphones
🔊 volumen sonido loud_sound
🔇 mudo silencio mute
🎤 micrófono microphone
📣 anuncio megáfono mega
🔔 campana aviso bell
🔕 sin_avisos no_bell
💬 comentario charla speech_balloon
💭 pensamiento thought_balloon
📧 correo mail email
💰 dinero plata moneybag
💸 gasto plata money_with_wings`,
  'Festejo y corazones': `
🎉 festejo fiesta tada
🎊 confeti fiesta confetti_ball
🎈 globo balloon
🎁 regalo gift
🎂 cumpleaños torta birthday
🎄 navidad árbol christmas_tree
🎅 papá_noel navidad santa
✨ brillo nuevo sparkles
⭐ estrella star
🌟 estrella_brillante star2
⚡ rayo rápido zap
❤️ corazón amor heart
🧡 corazón_naranja orange_heart
💛 corazón_amarillo yellow_heart
💚 corazón_verde green_heart
💙 corazón_azul blue_heart
💜 corazón_violeta purple_heart
🖤 corazón_negro black_heart
🤍 corazón_blanco white_heart
💔 corazón_roto broken_heart
💕 corazones amor two_hearts
💖 corazón_brillante sparkling_heart
🌹 rosa rose
🌸 flor cherry_blossom
🍀 trébol suerte four_leaf_clover`,
  'Comida, animales y clima': `
☕ café coffee
🧉 mate
🍺 cerveza birra beer
🍻 brindis cerveza beers
🥂 salud brindis champagne_glass
🍷 vino wine_glass
🍕 pizza
🍔 hamburguesa hamburger
🍟 papas_fritas fries
🥟 empanada dumpling
🥩 asado carne cut_of_meat
🥐 medialuna croissant
🍪 galleta cookie
🍫 chocolate chocolate_bar
🍿 pochoclo palomitas popcorn
🍎 manzana apple
🍌 banana plátano
🥑 palta aguacate avocado
🐶 perro dog
🐱 gato cat
🐭 ratón mouse_face
🐸 rana frog
🐵 mono monkey_face
🐷 chancho cerdo pig
🐔 gallina chicken
🐧 pingüino penguin
🦆 pato duck
🦄 unicornio unicorn
🐝 abeja bee
🐢 tortuga lento turtle
🐙 pulpo octopus
🐟 pez pescado fish
🦈 tiburón shark
🦖 dinosaurio trex t_rex
🐌 caracol lento snail
☀️ sol sunny
🌙 luna noche moon
🌧️ lluvia rain
⛈️ tormenta thunderstorm
❄️ nieve copo snowflake
🌈 arcoíris rainbow
🌍 mundo tierra earth`,
};

export const plano = (s) => s.toLowerCase().replace(/[áéíóúüñ]/g, (c) => 'aeiouun'['áéíóúüñ'.indexOf(c)]);

// [{ grupo, emojis: [{ emoji, nombre, claves }] }]; claves[0] es el nombre, todas sin acentos.
export const gruposEmojis = Object.entries(GRUPOS).map(([grupo, lineas]) => ({
  grupo,
  emojis: lineas.trim().split('\n').map((linea) => {
    const [emoji, ...palabras] = linea.split(' ');
    return { emoji, nombre: palabras[0], claves: palabras.map(plano) };
  }),
}));
const todos = gruposEmojis.flatMap((g) => g.emojis);
export const datosDe = (emoji) => todos.find((e) => e.emoji === emoji);

// El que se llama exactamente así (":fuego:").
export function emojiExacto(palabra) {
  const p = plano(palabra);
  return todos.find((e) => e.claves[0] === p) ?? todos.find((e) => e.claves.includes(p));
}

// Los que empiezan con lo escrito. Primero los exactos, después por nombre (el más corto
// antes) y después por otra palabra.
export function buscarEmojis(texto, tope = Infinity) {
  const p = plano(texto.trim()).replace(/\s+/g, '_');
  if (!p) return [];
  const puntos = ({ claves }) => {
    if (claves[0] === p) return 0;
    if (claves.includes(p)) return 1;
    if (claves[0].startsWith(p)) return 2;
    if (claves.some((c) => c.startsWith(p))) return 3;
    return claves.some((c) => c.includes(`_${p}`)) ? 4 : 5;
  };
  return todos.map((e) => [puntos(e), e]).filter(([n]) => n < 5)
    .sort((a, b) => a[0] - b[0] || a[1].nombre.length - b[1].nombre.length)
    .slice(0, tope).map(([, e]) => e);
}
