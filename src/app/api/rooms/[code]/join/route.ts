import { env, fail, getRoom, json, randomToken, sha256 } from "@/lib/server";

const COLORS = ["#f43f5e", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#3b82f6", "#a855f7", "#ec4899"];

export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[code]/join">) {
  const { code } = await ctx.params;
  const { nickname } = (await req.json().catch(() => ({}))) as { nickname?: string };
  const nick = Array.from(nickname?.trim() ?? "").slice(0, 24).join(""); // por caracteres, no por unidades UTF-16 (emojis)
  if (!nick) return fail("Escribe un nickname");
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) return fail("La sala no existe o ya se cerró", 404);
  const id = crypto.randomUUID();
  const token = randomToken();
  try {
    await e.DB.prepare(
      "INSERT INTO participants (id, room_id, token_hash, nickname, color, joined_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(id, room.id, await sha256(token), nick, COLORS[Math.floor(Math.random() * COLORS.length)], Date.now())
      .run();
  } catch (err) {
    if (String(err).includes("UNIQUE")) return fail("Ese nickname ya está en uso en esta sala", 409);
    throw err;
  }
  return json({ id, token, nickname: nick }, 201);
}
