// Worker propio (ver https://opennext.js.org/cloudflare/howtos/custom-worker):
// /ws/<CODIGO> va al Durable Object de la sala; todo lo demás lo atiende Next.js.
import { DurableObject } from "cloudflare:workers";
// `.open-next/worker.js` se genera en el build
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import { default as handler } from "./.open-next/worker.js";

export class RoomHub extends DurableObject<CloudflareEnv> {
  constructor(ctx: DurableObjectState, env: CloudflareEnv) {
    super(ctx, env);
    // Responde los pings de los clientes sin despertar al objeto (Hibernation API)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(req: Request) {
    if (new URL(req.url).pathname === "/broadcast") {
      const msg = await req.text();
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(msg);
        } catch {}
      }
      return new Response("ok");
    }
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Se esperaba WebSocket", { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  // shortcut: los clientes no mandan nada aparte del ping; el now_playing en vivo de la TV llega cuando haga falta (barra de progreso)
  async webSocketMessage() {}
}

export default {
  async fetch(req: Request, env: CloudflareEnv, ctx: ExecutionContext) {
    const m = new URL(req.url).pathname.match(/^\/ws\/([A-Z]{6})$/);
    if (m) return env.ROOM_HUB.get(env.ROOM_HUB.idFromName(m[1])).fetch(req);
    return handler.fetch(req, env, ctx);
  },
} satisfies ExportedHandler<CloudflareEnv>;
