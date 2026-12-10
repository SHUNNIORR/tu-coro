// Worker propio (ver https://opennext.js.org/cloudflare/howtos/custom-worker):
// /ws/<CODIGO> va al Durable Object de la sala; todo lo demás lo atiende Next.js.
import { DurableObject } from "cloudflare:workers";
import { IDLE_MS } from "./src/lib/limits";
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
    const url = new URL(req.url);
    if (url.pathname === "/broadcast") {
      // Cada cambio corre la alarma de cierre por inactividad
      await this.ctx.storage.put("code", url.searchParams.get("code"));
      await this.ctx.storage.setAlarm(Date.now() + IDLE_MS + 60_000);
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

  // Cierra la sala si sigue sin actividad y avisa: TV y celulares piden el estado, reciben 410 y muestran el cierre
  async alarm() {
    const code = await this.ctx.storage.get<string>("code");
    if (!code) return;
    const res = await this.env.DB.prepare("UPDATE rooms SET status = 'closed' WHERE code = ? AND status = 'active' AND last_activity < ?")
      .bind(code, Date.now() - IDLE_MS)
      .run();
    if (res.meta.changes)
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(JSON.stringify({ type: "changed" }));
        } catch {}
      }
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
