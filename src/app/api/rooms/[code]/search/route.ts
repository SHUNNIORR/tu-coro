import { cleanText, env, fail, getParticipant, getRoom, json } from "@/lib/server";

export type SearchResult = { id: string; title: string; channel: string; thumbnail: string | null };

// search.list cuesta 100 de las 10.000 unidades diarias (~100 búsquedas al día): cada búsqueda se guarda 24 h en KV.
const DAY = 24 * 60 * 60;

// La API devuelve los títulos con entidades HTML (&#39;, &amp;…)
const unescape = (s: string) =>
  s.replace(/&(#\d+|amp|quot|lt|gt|apos);/g, (_, e: string) =>
    e[0] === "#" ? String.fromCodePoint(Number(e.slice(1))) : ({ amp: "&", quot: '"', lt: "<", gt: ">", apos: "'" })[e]!,
  );

export async function GET(req: Request, ctx: RouteContext<"/api/rooms/[code]/search">) {
  const { code } = await ctx.params;
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) return fail("La sala no existe o ya se cerró", 404);
  // Solo quien está en la sala gasta cuota
  if (!(await getParticipant(e.DB, room, req))) return fail("Únete a la sala primero", 401);

  let q = cleanText(new URL(req.url).searchParams.get("q"), 80).toLowerCase();
  if (q.length < 2) return fail("Escribe al menos 2 letras");
  if (!q.includes("karaoke")) q += " karaoke";

  const key = `search:${q}`;
  const cached = await e.SEARCH_CACHE.get<SearchResult[]>(key, "json");
  if (cached) return json({ results: cached });

  if (!e.YOUTUBE_API_KEY) return fail("La búsqueda no está configurada. Pega el link de YouTube.", 503);
  const params = new URLSearchParams({
    part: "snippet", type: "video", videoEmbeddable: "true", maxResults: "10", q, key: e.YOUTUBE_API_KEY,
  });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
  if (!res.ok) {
    console.warn("YouTube search falló", res.status, await res.text());
    return fail(
      res.status === 403 ? "Se acabaron las búsquedas de hoy. Pega el link de YouTube." : "La búsqueda falló. Pega el link de YouTube.",
      503,
    );
  }
  const data = (await res.json()) as {
    items: { id: { videoId: string }; snippet: { title: string; channelTitle: string; thumbnails?: { medium?: { url: string } } } }[];
  };
  const results: SearchResult[] = data.items.map((it) => ({
    id: it.id.videoId,
    title: unescape(it.snippet.title),
    channel: unescape(it.snippet.channelTitle),
    thumbnail: it.snippet.thumbnails?.medium?.url ?? null,
  }));
  await e.SEARCH_CACHE.put(key, JSON.stringify(results), { expirationTtl: DAY });
  return json({ results });
}
