<p align="center">
  <img src="public/logo.svg" alt="Logo de Tu Coro: un talón de entrada con la C de cartel" width="96">
</p>

<h1 align="center">Tu Coro</h1>

<p align="center">
  Karaoke con amigos: una pantalla pone los videos y cada quien pide su canción desde el celular.<br>
  <a href="https://tu-coro.jperezpenaranda.workers.dev"><b>Probar en vivo →</b></a>
</p>

<p align="center">
  <a href="https://github.com/SHUNNIORR/tu-coro/actions/workflows/ci.yml"><img src="https://github.com/SHUNNIORR/tu-coro/actions/workflows/ci.yml/badge.svg?branch=main" alt="Estado de CI/CD"></a>
</p>

<p align="center">
  <a href="https://youtu.be/7fyYrd8iej8"><img src="docs/capturas/video-lanzamiento.jpg" alt="Ver el video de lanzamiento de Tu Coro en YouTube" width="820"></a><br>
  <a href="https://youtu.be/7fyYrd8iej8"><b>▶ Ver el video de lanzamiento</b></a>
</p>

<p align="center">
  <img src="docs/capturas/tv-sonando.png" alt="Pantalla de la TV: video de YouTube a la izquierda y el talón con quién canta, la cola y el QR a la derecha" width="820">
</p>

**Lo que trae:** salas sin registro con QR · busca canciones sin salir de la app o pega un link · cambia tu nombre y tu color cuando quieras · límite de canciones por persona para que nadie acapare · canciones de hasta 10 minutos · cola en vivo en todos los celulares · la TV avisa quién sigue.

## Cómo funciona

1. **El host crea la sala** en la TV o laptop que va a poner los videos. Toca "Empezar karaoke" (desbloquea el audio y pone la pantalla completa).
2. **Los invitados escanean el QR** o escriben el código de 6 letras. Solo piden un nickname, sin registro.
3. **Cada invitado busca su canción o pega un link de YouTube.** La búsqueda trae versiones karaoke que se pueden reproducir fuera de YouTube, y la app vuelve a validar el video antes de encolarlo.
4. **La TV reproduce en estricto orden de llegada.** Cuando termina una canción pasa sola a la siguiente; si un video falla, lo salta.
5. **Todos ven la cola en vivo.** En el celular aparece "Sonando en estos momentos...", la cola y "Te toca en N". En la TV, el panel lateral (el *talón*) se agranda en los últimos 30 segundos para que todos vean quién sigue.

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/capturas/inicio.png" alt="Pantalla de inicio para crear una sala"><br><sub>Inicio: crear sala o entrar con código</sub></td>
    <td align="center" width="50%"><img src="docs/capturas/tv-espera.png" alt="TV esperando la primera canción con el QR grande"><br><sub>TV esperando: "Escenario libre" y el QR para unirse</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/capturas/celular-unirse.png" alt="Celular pidiendo el nickname para entrar" width="300"><br><sub>Celular: entrar solo con un nickname</sub></td>
    <td align="center" width="50%"><img src="docs/capturas/celular-cola.png" alt="Celular con lo que suena, el turno y la cola" width="300"><br><sub>Celular: lo que suena, tu turno y la cola</sub></td>
  </tr>
</table>

### El flujo de una canción

```mermaid
sequenceDiagram
    autonumber
    actor I as Invitado (celular)
    participant API as Next.js (rutas API)
    participant DB as D1
    participant Hub as RoomHub (Durable Object)
    actor TV as Host (TV)

    I->>API: POST /api/rooms/CODIGO/songs (link + token)
    API->>API: Extrae el ID y valida con oEmbed de YouTube
    API->>DB: INSERT en queue_items (al final de la cola)
    API->>Hub: broadcast "changed"
    Hub-->>TV: changed (WebSocket)
    Hub-->>I: changed (WebSocket)
    TV->>API: GET /api/rooms/CODIGO
    I->>API: GET /api/rooms/CODIGO
    Note over TV: Reproduce con la YouTube IFrame API.<br/>A 30 s del final agranda el talón.
    TV->>API: POST /api/rooms/CODIGO/advance (al terminar o si falla)
    API->>DB: Marca cantada / error y pone "sonando" la siguiente
    API->>Hub: broadcast "changed"
    Hub-->>I: changed → "Sonando en estos momentos..." y "Te toca en N"
```

## Funcionalidades

- **Salas sin registro.** El host recibe un token secreto guardado en su navegador; solo esa pantalla controla la sala. Otra persona que abra `/tv` no puede manejar nada.
- **Unirse por QR o código.** El QR se genera en el cliente con `qrcode`; el código de 6 letras sirve para escribirlo a mano. El celular puede compartir el link con Web Share o copiarlo.
- **Búsqueda dentro de la app.** Un solo campo: si escribes un artista o canción busca (agrega "karaoke" a la búsqueda) y si pegas un link lo agrega directo. Cada búsqueda queda guardada 24 h en KV para no gastar la cuota de YouTube.
- **Cambiar nickname y color.** Desde el celular, en "Cambiar nombre o color". La cola y la TV se actualizan al instante.
- **Salir de la sala.** El invitado puede irse desde el celular: se quitan sus canciones en espera (la que suena sigue) y su nickname queda libre.
- **Límite de canciones por persona.** El host lo elige en la TV antes de empezar (sin límite, 1, 2, 3 o 5). Cuenta solo las que esperan en cola, no la que está sonando.
- **Canciones de hasta 10 minutos.** Al pedir una canción se revisa su duración con `videos.list` y se rechazan los videos más largos y las transmisiones en vivo. Sin API key no se revisa.
- **Salas que se cierran solas.** Si pasan 2 horas sin cambios (canciones, turnos, ajustes), la sala se cierra y la TV y los celulares muestran el cierre. Lo hace una alarma del Durable Object de la sala, sin cron.
- **Cola en orden de llegada.** Si Juan pide, luego Carla y luego Juan otra vez, el orden es Juan, Carla, Juan.
- **Control del host.** Pausar, saltar, subir o bajar canciones y quitar cualquiera. Cada invitado puede quitar las suyas mientras sigan en cola.
- **Videos bloqueados filtrados.** Los que no permiten reproducirse fuera de YouTube se rechazan al agregarlos, y si alguno falla en la TV se salta solo.
- **Los invitados no cargan el video.** Ven título, miniatura y quién canta, sin audio duplicado ni gasto de datos.
- **Pensado para la TV.** Pantalla completa, Wake Lock para que no se apague, y el talón lateral que nunca tapa el reproductor (lo exigen las políticas de YouTube).
- **Tiempo real con reconexión.** Si se cae el WebSocket, los clientes se reconectan y vuelven a pedir el estado.

## Arquitectura

### Infraestructura actual (fases 1 y 2)

Todo corre en el plan gratuito de Cloudflare, sin servidor propio que mantener.

```mermaid
flowchart LR
    subgraph Clientes
        TV["Host: TV o laptop<br/>YouTube IFrame API"]
        Cel["Invitados: celulares"]
    end

    subgraph CF["Cloudflare Workers (plan gratis)"]
        W["worker.ts<br/>(worker propio)"]
        Next["Next.js vía OpenNext<br/>páginas + rutas /api"]
        Assets[("Assets estáticos")]
        Hub["Durable Object RoomHub<br/>uno por sala, WebSockets<br/>con Hibernation API"]
        D1[("D1 (SQLite)<br/>rooms · participants · queue_items")]
        KV[("KV<br/>caché de búsquedas 24 h")]
    end

    YT["YouTube<br/>oEmbed + reproductor embebido"]
    YTD["YouTube Data API v3<br/>search.list"]

    TV -- HTTP --> W
    Cel -- HTTP --> W
    TV <-.->|WebSocket /ws/CODIGO| W
    Cel <-.->|WebSocket /ws/CODIGO| W
    W -- "/ws/*" --> Hub
    W -- "todo lo demás" --> Next
    Next --> Assets
    Next -- "lee y escribe" --> D1
    Next -- "avisa: changed" --> Hub
    Next -- "valida el video" --> YT
    Next -- "busca canciones" --> KV
    KV -.->|si no está en caché| YTD
    TV -- "reproduce" --> YT
```

| Pieza | Para qué |
| --- | --- |
| **Next.js en Workers** ([OpenNext](https://opennext.js.org/cloudflare)) | Páginas (`/`, `/r/CODIGO`, `/r/CODIGO/tv`) y rutas API |
| **`worker.ts`** | Worker propio: manda `/ws/*` al Durable Object y el resto a Next.js |
| **D1** | Fuente de verdad: salas, participantes y cola |
| **Durable Object `RoomHub`** | Mantiene los WebSockets de una sala y reenvía `changed` a todos. Su alarma cierra la sala tras 2 h sin actividad |
| **YouTube oEmbed** | Valida que el video exista y se pueda embeber, y trae título y miniatura. No necesita API key |
| **YouTube Data API v3** | Búsqueda (`search.list`, solo videos embebibles) y duración de cada canción pedida (`videos.list`, 1 unidad). La key va como Secret `YOUTUBE_API_KEY` y nunca llega al navegador |
| **KV `SEARCH_CACHE`** | Guarda cada búsqueda 24 h. `search.list` cuesta 100 de las 10.000 unidades diarias, o sea ~100 búsquedas nuevas al día |

Cada cambio en D1 avisa al `RoomHub`, que manda `changed` a todos los sockets, y los clientes vuelven a pedir `GET /api/rooms/CODIGO`. El tiempo de reproducción no se guarda: lo maneja la TV.

### Infraestructura planeada (fase 3)

Las fases siguen el [plan del proyecto](https://claude.ai/artifact/VqYnt8b5nxrTGo5GwbC8oZ). Lo nuevo está en naranja; el centro sigue siendo el mismo Durable Object por sala.

```mermaid
flowchart LR
    subgraph Clientes
        TV["Host: TV o laptop"]
        Cel["Invitados: celulares"]
    end

    subgraph CF["Cloudflare"]
        W["worker.ts"]
        Next["Next.js vía OpenNext"]
        Hub["RoomHub (Durable Object)<br/>+ reacciones en la TV"]
        D1[("D1<br/>+ historial, favoritos, salas guardadas")]
        Sec{{"Secrets<br/>claves VAPID"}}
    end

    Push["Servicio Web Push<br/>del navegador"]

    Cel --> W
    TV --> W
    W --> Hub
    W --> Next
    Next --> D1
    Next --> Hub
    Sec -.->|solo en el servidor| Next
    Next -- "te toca pronto" --> Push
    Push -.-> Cel

    classDef nuevo fill:#ff5b1f22,stroke:#ff5b1f,stroke-width:2px
    class Sec,Push nuevo
```

| Fase | Qué agrega | Infraestructura nueva |
| --- | --- | --- |
| **1 · MVP jugable** (hecha) | Crear sala, unirse por QR, encolar pegando un link, la TV reproduce en orden, talón a 30 s, salta videos con error. El host ya puede reordenar y quitar. | Workers + D1 + Durable Object |
| **2 · Comodidad** (hecha) | Búsqueda dentro de la app, cambiar nickname y color, límite de canciones por persona. Se decidió no hacerla instalable como PWA. | **YouTube Data API** con la key como **Secret**, **KV** para cachear búsquedas (la cuota de `search.list` es de ~100 búsquedas al día) |
| **3 · Extras** | Aviso de turno por push, historial y favoritos, reacciones en la TV, salas guardadas | **Web Push** con claves VAPID, tablas nuevas en D1, mensajes de reacción por el `RoomHub` |
| Mantenimiento (hecho) | Cerrar salas con 2 h sin actividad | Alarma del Durable Object `RoomHub` |

Una noche típica (4 h, 10 personas) queda muy por debajo de los límites gratis de Workers, D1, KV y Durable Objects. El único límite que hay que vigilar es la cuota de búsqueda de YouTube; si se acaba, la app lo dice y se puede seguir pegando links.

## Estructura del código

| Ruta | Qué es |
| --- | --- |
| `src/app/page.tsx` | Inicio: crear sala o entrar con código |
| `src/app/r/[code]/tv/page.tsx` | Pantalla del host: reproductor de YouTube + talón con cola y QR (se agranda en los últimos 30 s) |
| `src/app/r/[code]/page.tsx` | Invitado: nickname, "Sonando en estos momentos...", agregar link, cola |
| `src/app/api/rooms/**` | API: crear sala, unirse, agregar/quitar/reordenar canciones, avanzar (`advance`) |
| `src/app/api/rooms/[code]/search/route.ts` | Búsqueda en YouTube con caché en KV |
| `src/lib/youtube.ts` | Saca el ID del video de cualquier formato de link (`youtu.be`, `watch?v=`, `shorts/`…) |
| `worker.ts` | Worker propio: `/ws/*` → Durable Object `RoomHub`; el resto → Next.js |
| `migrations/` | Esquema D1 |
| `tests/` | Pruebas de API y de punta a punta |

## Correr en local

Requiere Node 22+ (`nvm use 22`).

```bash
npm install
cp .dev.vars.example .dev.vars   # y pon tu YOUTUBE_API_KEY (sin key la búsqueda se apaga y se pegan links)
npm run db:migrate:local   # crea las tablas en el D1 local
npm run preview            # build de OpenNext + wrangler dev en http://localhost:8787
```

Usa `npm run preview`, no `npm run dev`: el WebSocket (`/ws/<CODIGO>`) lo atiende `worker.ts`, que solo corre con wrangler.
Con `next dev` la app funciona pero sin tiempo real (hay que recargar).

Para probar desde el celular en la misma red, levanta el servidor con `npx wrangler dev --ip 0.0.0.0 --port 8787` y abre la TV con el nombre de la Mac, no con su IP: `http://<nombre>.local:8787` (el nombre sale de `scutil --get LocalHostName`). YouTube no reproduce videos en páginas abiertas desde una IP (error 150) y la TV los saltaría todos. Los celulares sí pueden entrar por `http://<ip-de-tu-mac>:8787`, porque no cargan el video.

## Pruebas

| Comando | Qué prueba |
| --- | --- |
| `npm test` | Parser de links de YouTube |
| `npm run test:api` | 31 casos límite de la API, incluidos nickname/color, límite por persona y búsqueda (con el servidor corriendo) |
| `npm run test:e2e` | TV + celular en Chrome sin ventana y sin sonido: unirse, encolar, avanzar, saltar, reordenar, videos bloqueados (con el servidor corriendo y Google Chrome instalado) |

Con `RESTART_CMD="<cómo reiniciar el servidor>"`, `test:e2e` también prueba la reconexión del WebSocket.

## CI/CD

[GitHub Actions](.github/workflows/ci.yml) corre en cada push y pull request:

1. **Pruebas:** lint, parser de links, y luego levanta el servidor local (wrangler + D1 local) para correr `test:api`. `test:e2e` se corre en local antes de subir: reproduce videos reales y YouTube no los deja sonar desde los servidores de GitHub.
2. **Despliegue:** solo en `main` y solo si las pruebas pasan. Aplica las migraciones de D1 en remoto, hace `npm run deploy` y revisa que la app responda. Nunca corren dos despliegues a la vez.

En un pull request solo corren las pruebas. También se puede lanzar a mano desde la pestaña Actions.

Para que el despliegue funcione, el repositorio necesita dos secrets en *Settings → Secrets and variables → Actions*:

| Secret | De dónde sale |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare → *My Profile → API Tokens → Create Token*, plantilla **Edit Cloudflare Workers**, agregando el permiso **Account · D1 · Edit** |
| `CLOUDFLARE_ACCOUNT_ID` | El Account ID que aparece en el panel de Workers de Cloudflare |

La key de YouTube no va en GitHub: es un Secret del Worker (`wrangler secret put YOUTUBE_API_KEY`) y se conserva entre despliegues.

## Desplegar

La app ya está publicada en **https://tu-coro.jperezpenaranda.workers.dev**. Para desplegar en otra cuenta:

```bash
npx wrangler login
npx wrangler d1 create tu-coro-db      # copia el database_id en wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put YOUTUBE_API_KEY  # la key de YouTube Data API v3
npm run deploy                          # el primer deploy crea el KV de la caché; copia su id en wrangler.jsonc
```

Para publicar cambios en la cuenta actual basta con hacer push a `main`: el CI/CD prueba y despliega. A mano también sirve `npm run deploy` (y `npm run db:migrate:remote` si hay migraciones nuevas).
