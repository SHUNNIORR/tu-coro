import { env, fail, getParticipant, getRoom, json, notifyRoom, roomSettings } from "@/lib/server";
import { parseYouTubeId } from "@/lib/youtube";

export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[code]/songs">) {
  const { code } = await ctx.params;
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) return fail("La sala no existe o ya se cerró", 404);
  const me = await getParticipant(e.DB, room, req);
  if (!me) return fail("Únete a la sala primero", 401);

  const max = roomSettings(room).maxPerPerson ?? 0;
  const { url } = (await req.json().catch(() => ({}))) as { url?: string };
  const youtubeId = parseYouTubeId(url ?? "");
  if (!youtubeId) return fail("Eso no parece un link de YouTube");

  // oEmbed no necesita API key y responde 401/403 cuando el video no se puede embeber.
  // shortcut: no da la duración; si hace falta, pasar a videos.list con API key (fase 2).
  const oembed = await fetch(
    `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`)}`,
  );
  if (oembed.status === 401 || oembed.status === 403)
    return fail("Ese video no permite reproducirse fuera de YouTube. Prueba una versión karaoke de otro canal.");
  if (!oembed.ok) return fail("No encontramos ese video (¿es privado o fue borrado?)");
  const meta = (await oembed.json()) as { title: string; author_name?: string; thumbnail_url?: string };

  const id = crypto.randomUUID();
  // La posición y el límite por persona se resuelven dentro del mismo INSERT, así dos pedidos simultáneos
  // no quedan empatados ni se saltan el límite (cuenta solo las que esperan; la que está sonando no)
  const res = await e.DB.prepare(
    `INSERT INTO queue_items (id, room_id, participant_id, youtube_id, title, channel, thumbnail, position, added_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, COALESCE(MAX(position), 0) + 1, ?8 FROM queue_items WHERE room_id = ?2
     HAVING ?9 = 0 OR (SELECT COUNT(*) FROM queue_items WHERE participant_id = ?3 AND status = 'queued') < ?9`,
  )
    .bind(id, room.id, me.id, youtubeId, meta.title, meta.author_name ?? null, meta.thumbnail_url ?? null, Date.now(), max)
    .run();
  if (!res.meta.changes)
    return fail(`Ya tienes ${max} ${max === 1 ? "canción" : "canciones"} en cola. Pide otra cuando suene una tuya.`, 409);
  await notifyRoom(e, room);
  return json({ id }, 201);
}
