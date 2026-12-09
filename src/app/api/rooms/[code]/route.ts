import { env, fail, getRoom, json } from "@/lib/server";

export async function GET(_req: Request, ctx: RouteContext<"/api/rooms/[code]">) {
  const { code } = await ctx.params;
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) return fail("La sala no existe o ya se cerró", 404);
  const { results } = await e.DB.prepare(
    `SELECT q.id, q.youtube_id, q.title, q.channel, q.thumbnail, q.position, q.status, q.participant_id, p.nickname, p.color
     FROM queue_items q JOIN participants p ON p.id = q.participant_id
     WHERE q.room_id = ? AND q.status IN ('queued', 'playing')
     ORDER BY q.status = 'playing' DESC, q.position`,
  )
    .bind(room.id)
    .all();
  return json({ room: { code: room.code, name: room.name }, queue: results });
}
