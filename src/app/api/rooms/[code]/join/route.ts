import { COLORS } from "@/lib/colors";
import { cleanText, env, fail, getParticipant, getRoom, json, notifyRoom, randomToken, sha256 } from "@/lib/server";

export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[code]/join">) {
  const { code } = await ctx.params;
  const { nickname } = (await req.json().catch(() => ({}))) as { nickname?: string };
  const nick = cleanText(nickname, 24);
  if (!nick) return fail("Escribe un nickname");
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) return fail("La sala no existe o ya se cerró", 404);
  const id = crypto.randomUUID();
  const token = randomToken();
  const color = COLORS[Math.floor(Math.random() * COLORS.length)];
  try {
    await e.DB.prepare(
      "INSERT INTO participants (id, room_id, token_hash, nickname, color, joined_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(id, room.id, await sha256(token), nick, color, Date.now())
      .run();
  } catch (err) {
    if (String(err).includes("UNIQUE")) return fail("Ese nickname ya está en uso en esta sala", 409);
    throw err;
  }
  return json({ id, token, nickname: nick, color }, 201);
}

// Cambiar nickname y/o color del propio invitado. Body: { nickname?, color? }
export async function PATCH(req: Request, ctx: RouteContext<"/api/rooms/[code]/join">) {
  const { code } = await ctx.params;
  const e = await env();
  const room = await getRoom(e.DB, code);
  if (!room) return fail("La sala no existe o ya se cerró", 404);
  const me = await getParticipant(e.DB, room, req);
  if (!me) return fail("Únete a la sala primero", 401);
  const body = (await req.json().catch(() => ({}))) as { nickname?: string; color?: string };
  const nick = body.nickname === undefined ? me.nickname : cleanText(body.nickname, 24);
  if (!nick) return fail("Escribe un nickname");
  if (body.color !== undefined && !COLORS.includes(body.color)) return fail("Color inválido");
  try {
    await e.DB.prepare("UPDATE participants SET nickname = ?, color = COALESCE(?, color) WHERE id = ?")
      .bind(nick, body.color ?? null, me.id)
      .run();
  } catch (err) {
    if (String(err).includes("UNIQUE")) return fail("Ese nickname ya está en uso en esta sala", 409);
    throw err;
  }
  await notifyRoom(e, room);
  return json({ nickname: nick });
}
