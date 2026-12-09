# Karaoke (nombre provisional)

Web para karaoke con amigos: el host crea una sala en la TV/laptop, los invitados entran por QR o URL con un nickname,
pegan links de YouTube y la TV los reproduce en orden de llegada.

Stack: Next.js en Cloudflare Workers (OpenNext) · D1 (salas, participantes, cola) · un Durable Object `RoomHub` por sala para WebSocket.

## Correr en local

Requiere Node 22+ (`nvm use 22`).

```bash
npm install
npm run db:migrate:local   # crea las tablas en el D1 local
npm run preview            # build de OpenNext + wrangler dev en http://localhost:8787
```

Usa `npm run preview`, no `npm run dev`: el WebSocket (`/ws/<CODIGO>`) lo atiende `worker.ts`, que solo corre con wrangler.
Con `next dev` la app funciona pero sin tiempo real (hay que recargar).

Para probar desde el celular en la misma red, abre `http://<ip-de-tu-mac>:8787` (`npx wrangler dev --ip 0.0.0.0`).

Tests:

- `npm test`: parser de links de YouTube.
- `npm run test:api`: 25 casos límite de la API (con el servidor corriendo).
- `npm run test:e2e`: TV + celular en Chrome sin ventana y sin sonido (con el servidor corriendo y Google Chrome instalado).
  Con `RESTART_CMD="<cómo reiniciar el servidor>"` también prueba la reconexión del WebSocket.

## Estructura

| Ruta | Qué es |
| --- | --- |
| `src/app/page.tsx` | Inicio: crear sala o entrar con código |
| `src/app/r/[code]/tv/page.tsx` | Pantalla del host: reproductor de YouTube + panel lateral con cola y QR (se agranda en los últimos 30 s) |
| `src/app/r/[code]/page.tsx` | Invitado: nickname, "Sonando en estos momentos...", agregar link, cola |
| `src/app/api/rooms/**` | API: crear sala, unirse, agregar/quitar/reordenar canciones, avanzar (`advance`) |
| `worker.ts` | Worker propio: `/ws/*` → Durable Object `RoomHub`; el resto → Next.js |
| `migrations/` | Esquema D1 |

Tiempo real: cada cambio en D1 avisa al `RoomHub`, que manda `changed` a todos los sockets y los clientes vuelven a pedir `GET /api/rooms/<CODIGO>`.

## Desplegar (cuando quieras)

```bash
npx wrangler login
npx wrangler d1 create karaoke-db      # copia el database_id en wrangler.jsonc
npm run db:migrate:remote
npm run deploy
```
