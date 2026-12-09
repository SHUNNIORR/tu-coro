import { env, fail, getParticipant, getRoom, json, notifyRoom } from "@/lib/server";
import { parseYouTubeId } from "@/lib/youtube";

export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[code]/songs">) {
  const { code } = await ctx.params;
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) return fail("La sala no existe o ya se cerró", 404);
  const me = await getParticipant(e.DB, room, req);
  if (!me) return fail("Únete a la sala primero", 401);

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
  // La posición se calcula dentro del mismo INSERT para que dos canciones simultáneas no queden empatadas
  await e.DB.prepare(
    `INSERT INTO queue_items (id, room_id, participant_id, youtube_id, title, channel, thumbnail, position, added_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, COALESCE(MAX(position), 0) + 1, ?8 FROM queue_items WHERE room_id = ?2`,
  )
    .bind(id, room.id, me.id, youtubeId, meta.title, meta.author_name ?? null, meta.thumbnail_url ?? null, Date.now())
    .run();
  await notifyRoom(e, room);
  return json({ id }, 201);
}
