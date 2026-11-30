# Web de la boda de Paula y Enrique

La web (con la entrada de la carta), un servidor en Node sin dependencias que guarda las confirmaciones, la preboda, las fotos y las canciones, y el panel de los novios.

```
boda-paula/
├── server.js          servidor: web + API + panel
├── public/            la web
│   ├── index.html     textos de la página
│   ├── musica/        ← cancion.mp3 (música de fondo)
│   ├── intro/         ← vídeo del mayordomo (ver intro/LEEME.txt)
│   └── img/           acuarelas sacadas de la invitación
├── privado/
│   └── preboda.html   sección de la preboda (solo se envía con el enlace especial)
├── admin/             panel de los novios (/admin)
└── data/              se crea sola: respuestas, fotos, canciones y ajustes
```

## Arrancarla

Con Docker (recomendado):

```bash
cp .env.example .env      # y rellénalo
docker compose up -d --build
```

Sin Docker (Node 18 o superior):

```bash
PORT=8081 ADMIN_PASSWORD='…' PUBLIC_URL=https://boda3.are-server.com node server.js
```

- Web: `http://IP-DEL-SERVIDOR:8081`
- Panel: `/admin` (usuario `novios`, contraseña la de `ADMIN_PASSWORD`)

El puerto por defecto es 8081 para que no choque con la web de Julia (8080) si están en la misma máquina.

## Publicarla con el túnel de Cloudflare

En el `config.yml` de cloudflared, antes de la regla final:

```yaml
ingress:
  - hostname: boda3.are-server.com
    service: http://IP-DEL-CONTENEDOR:8081
  - service: http_status:404
```

`cloudflared tunnel route dns <túnel> boda3.are-server.com` y reiniciar cloudflared. Si el túnel se gestiona desde el panel de Zero Trust, se añade como «Public hostname» con el mismo servicio. `PUBLIC_URL` en `.env` tiene que ser esa misma dirección (la usan YouTube y la imagen al compartir por WhatsApp).

## Canciones y lista de YouTube

Los invitados buscan canciones, escuchan 30 segundos y pulsan «Añadir». El buscador usa Deezer (y, si falla, iTunes): son gratis y no necesitan cuenta. También se puede pegar un enlace de YouTube. Si los novios han conectado YouTube, el servidor busca el vídeo de cada canción y lo mete solo en su lista; si no, las canciones se guardan igual y entran cuando la conectéis.

Configurarlo (una vez):

1. <https://console.cloud.google.com> → crea un proyecto (por ejemplo «Boda Paula»).
2. «APIs y servicios» → «Biblioteca» → **YouTube Data API v3** → «Habilitar».
3. «Google Auth Platform» (antes «Pantalla de consentimiento de OAuth»): tipo **Externo**, nombre de la app y tu email. En «Público» pulsa **Publicar app** para pasarla a «En producción»: si se queda en «Prueba», Google retira el permiso a los 7 días. No hace falta mandarla a verificar; al conectar saldrá «Google no ha verificado esta aplicación» → «Configuración avanzada» → «Ir a…».
4. «Clientes» → «Crear cliente» → tipo **Aplicación web** → URI de redirección autorizada: `https://boda3.are-server.com/admin/youtube/callback` (tu `PUBLIC_URL` + `/admin/youtube/callback`). Para probar en local añade también `http://localhost:8081/admin/youtube/callback`.
5. Copia el ID de cliente y el secreto en `.env` (`YOUTUBE_CLIENT_ID` y `YOUTUBE_CLIENT_SECRET`) y reinicia.
6. Panel → Canciones → «Conectar YouTube» con la cuenta de los novios (tiene que tener canal de YouTube) → «Crear una lista nueva». La lista se crea «no listada»: solo la ve quien tenga el enlace, que sale en la web.

Cupo gratuito de YouTube: unas 100 búsquedas y 10.000 unidades al día. Cada canción gasta una búsqueda y 50 unidades, así que entran unas 100 al día. Si un día se proponen más, se quedan «pendientes» y entran solas cuando Google renueva el cupo (sobre las 9:00, hora de España). Si YouTube elige un vídeo que no es (una versión en directo, un karaoke…), en el panel «Cambiar vídeo» y pegas el bueno.

Las sugerencias («Si te gusta X, quizá también…») salen de artistas parecidos en Deezer; sin pistas, salen clásicos de boda.

## El panel

- **Invitados**: quién viene, acompañantes, alergias y mensajes. Si alguien confirma dos veces con el mismo nombre, cuenta la última. Botón para descargarlo en Excel.
- **Preboda**: el enlace especial y quién viene (y cuántos).
- **Canciones**: la conexión con YouTube, todo lo propuesto y si cada canción está en la lista, pendiente o sin encontrar. «Cambiar vídeo» por si YouTube eligió otro; borrar una canción la quita también de la lista.
- **Fotos**: subir las vuestras (salen en «Nuestras fotos»), ocultar o borrar las de los invitados, abrir o cerrar la subida y descargarlas todas en un zip.
- **Ajustes**: IBAN, preguntas frecuentes y datos de la preboda. Se ven en la web al momento.

## La preboda

Solo la ve quien abre la web con el enlace especial (`https://…/?p=CLAVE`, se copia desde el panel). El móvil lo recuerda, así que vale con abrirlo una vez. «Cambiar enlace» invalida el anterior.

## Lo que falta por poner

| Qué | Dónde |
| --- | --- |
| Canción de fondo | `public/musica/cancion.mp3` (si no está, no salen los botones de música) |
| IBAN, niños, autobús, sitio de la preboda | Panel → Ajustes |
| Vuestras fotos | Panel → Fotos |

## La entrada del mayordomo

El vídeo está en `public/intro/` (vertical para móvil y horizontal para ordenador). Al acabar, la carta de la bandeja se puede tocar: el sobre se abre y la invitación vuela a la portada. Se hizo en Blender 4.5 con modelos libres (personaje Microsoft Rocketbox con captura de movimiento real, muebles y texturas de Poly Haven, azulejos dibujados a juego con la invitación). El proyecto para retocarlo está en `Descargas\boda-intro` (ver `public/intro/LEEME.txt`).

## Copia de seguridad

Todo está en el volumen `datos` (o en `data/` sin Docker):

```bash
docker run --rm -v boda-paula_datos:/d -v "$PWD":/b alpine tar czf /b/boda-backup.tgz -C /d .
```
