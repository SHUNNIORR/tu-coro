import { env, fail, getRoom, isHost, json, notifyRoom, roomSettings } from "@/lib/server";

export async function GET(_req: Request, ctx: RouteContext<"/api/rooms/[code]">) {
  const { code } = await ctx.params;
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) {
    // 410 deja a los clientes distinguir "terminó" de "no existe" para mostrar la pantalla de cierre
    const closed = await e.DB.prepare("SELECT 1 FROM rooms WHERE code = ? AND status = 'closed'").bind(code.toUpperCase()).first();
    return closed ? fail("El host terminó esta sala", 410) : fail("La sala no existe", 404);
  }
  const { results } = await e.DB.prepare(
    `SELECT q.id, q.youtube_id, q.title, q.channel, q.thumbnail, q.position, q.status, q.participant_id, p.nickname, p.color
     FROM queue_items q JOIN participants p ON p.id = q.participant_id
     WHERE q.room_id = ? AND q.status IN ('queued', 'playing')
     ORDER BY q.status = 'playing' DESC, q.position`,
  )
    .bind(room.id)
    .all();
  return json({ room: { code: room.code, name: room.name, settings: roomSettings(room) }, queue: results });
}

// Ajustes de la sala: solo el host. Body: { maxPerPerson } (canciones en cola por persona, 0 = sin límite)
export async function PATCH(req: Request, ctx: RouteContext<"/api/rooms/[code]">) {
  const { code } = await ctx.params;
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) return fail("La sala no existe o ya se cerró", 404);
  if (!(await isHost(room, req))) return fail("Solo el host puede cambiar los ajustes", 403);
  const { maxPerPerson } = (await req.json().catch(() => ({}))) as { maxPerPerson?: number };
  if (!Number.isInteger(maxPerPerson) || maxPerPerson! < 0 || maxPerPerson! > 20) return fail("Límite inválido (0 a 20)");
  const settings = { ...roomSettings(room), maxPerPerson };
  await e.DB.prepare("UPDATE rooms SET settings = ? WHERE id = ?").bind(JSON.stringify(settings), room.id).run();
  await notifyRoom(e, room);
  return json({ settings });
}

// Terminar la sala: solo el host. Después de esto no se puede unir nadie ni agregar canciones.
export async function DELETE(req: Request, ctx: RouteContext<"/api/rooms/[code]">) {
  const { code } = await ctx.params;
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) return fail("La sala no existe o ya se cerró", 404);
  if (!(await isHost(room, req))) return fail("Solo el host puede terminar la sala", 403);
  await e.DB.prepare("UPDATE rooms SET status = 'closed' WHERE id = ?").bind(room.id).run();
  await notifyRoom(e, room);
  return json({ ok: true });
}
