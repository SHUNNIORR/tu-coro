import { env, fail, getParticipant, getRoom, isHost, json, notifyRoom } from "@/lib/server";

// Reordenar: solo el host. Body: { position } (número fraccionario entre los vecinos).
export async function PATCH(req: Request, ctx: RouteContext<"/api/rooms/[code]/songs/[id]">) {
  const { code, id } = await ctx.params;
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) return fail("La sala no existe o ya se cerró", 404);
  if (!(await isHost(room, req))) return fail("Solo el host puede reordenar", 403);
  const { position } = (await req.json().catch(() => ({}))) as { position?: number };
  if (typeof position !== "number" || !Number.isFinite(position)) return fail("position inválida");
  await e.DB.prepare("UPDATE queue_items SET position = ? WHERE id = ? AND room_id = ? AND status = 'queued'")
    .bind(position, id, room.id)
    .run();
  await notifyRoom(e, room);
  return json({ ok: true });
}

// Quitar de la cola: el host cualquiera, el invitado solo las suyas.
export async function DELETE(req: Request, ctx: RouteContext<"/api/rooms/[code]/songs/[id]">) {
  const { code, id } = await ctx.params;
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) return fail("La sala no existe o ya se cerró", 404);
  const host = await isHost(room, req);
  const me = host ? null : await getParticipant(e.DB, room, req);
  if (!host && !me) return fail("No autorizado", 401);
  const res = await e.DB.prepare(
    "UPDATE queue_items SET status = 'skipped' WHERE id = ? AND room_id = ? AND status = 'queued' AND (? OR participant_id = ?)",
  )
    .bind(id, room.id, host ? 1 : 0, me?.id ?? "")
    .run();
  if (!res.meta.changes) return fail("No puedes quitar esa canción", 403);
  await notifyRoom(e, room);
  return json({ ok: true });
}
