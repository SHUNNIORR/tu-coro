import { env, fail, getRoom, isHost, json, notifyRoom } from "@/lib/server";

const RESULTS = ["sung", "skipped", "error"];

// Lo llama la TV: cierra la canción que sonaba (si la hay) y pone a sonar la siguiente en la cola.
export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[code]/advance">) {
  const { code } = await ctx.params;
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) return fail("La sala no existe o ya se cerró", 404);
  if (!(await isHost(room, req))) return fail("Solo el host controla la reproducción", 403);
  const { finishedId, result = "sung" } = (await req.json().catch(() => ({}))) as { finishedId?: string; result?: string };
  if (!RESULTS.includes(result)) return fail("result inválido");
  await e.DB.batch([
    e.DB.prepare("UPDATE queue_items SET status = ? WHERE id = ? AND room_id = ? AND status = 'playing'").bind(result, finishedId ?? "", room.id),
    e.DB.prepare(
      `UPDATE queue_items SET status = 'playing'
       WHERE id = (SELECT id FROM queue_items WHERE room_id = ?1 AND status = 'queued' ORDER BY position LIMIT 1)
         AND NOT EXISTS (SELECT 1 FROM queue_items WHERE room_id = ?1 AND status = 'playing')`,
    ).bind(room.id),
  ]);
  await notifyRoom(e, room);
  return json({ ok: true });
}
