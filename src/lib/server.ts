import { getCloudflareContext } from "@opennextjs/cloudflare";
import { IDLE_MS } from "@/lib/limits";

export async function env() {
  return (await getCloudflareContext({ async: true })).env as CloudflareEnv;
}

export const json = (data: unknown, status = 200) => Response.json(data, { status });
export const fail = (error: string, status = 400) => json({ error }, status);

// Texto visible (nombres): une tildes (NFC), quita marcas sueltas tipo "zalgo" (menos el selector de emoji),
// junta espacios y corta por caracteres, no por unidades UTF-16, para no partir emojis.
export function cleanText(text: unknown, max: number) {
  if (typeof text !== "string") return "";
  const clean = text.normalize("NFC").replace(/(?!\uFE0F)\p{M}/gu, "").replace(/\s+/g, " ").trim();
  return Array.from(clean).slice(0, max).join("").trim();
}

export function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function bearer(req: Request) {
  return req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
}

export type Room = { id: string; code: string; name: string | null; host_token_hash: string; status: string; settings: string; last_activity: number };
export type Settings = { maxPerPerson?: number }; // 0 o sin definir = sin límite
export const roomSettings = (room: Room) => JSON.parse(room.settings || "{}") as Settings;

// Una sala inactiva por más de IDLE_MS se cierra al tocarla (la alarma del RoomHub avisa a los que están conectados)
export async function getRoom(db: D1Database, code: string) {
  const room = await db.prepare("SELECT * FROM rooms WHERE code = ? AND status = 'active'").bind(code.toUpperCase()).first<Room>();
  if (room && Date.now() - room.last_activity > IDLE_MS) {
    await db.prepare("UPDATE rooms SET status = 'closed' WHERE id = ?").bind(room.id).run();
    return null;
  }
  return room;
}

export async function isHost(room: Room, req: Request) {
  const token = bearer(req);
  return !!token && (await sha256(token)) === room.host_token_hash;
}

export async function getParticipant(db: D1Database, room: Room, req: Request) {
  const token = bearer(req);
  if (!token) return null;
  return db
    .prepare("SELECT id, nickname FROM participants WHERE room_id = ? AND token_hash = ?")
    .bind(room.id, await sha256(token))
    .first<{ id: string; nickname: string }>();
}

// Avisa a todos los conectados de la sala que algo cambió; ellos vuelven a pedir el estado.
export async function notifyRoom(e: CloudflareEnv, room: Pick<Room, "id" | "code">) {
  await e.DB.prepare("UPDATE rooms SET last_activity = ? WHERE id = ?").bind(Date.now(), room.id).run();
  try {
    const stub = e.ROOM_HUB.get(e.ROOM_HUB.idFromName(room.code));
    await stub.fetch(`https://room/broadcast?code=${room.code}`, { method: "POST", body: JSON.stringify({ type: "changed" }) });
  } catch (err) {
    // shortcut: en `next dev` no existe el Durable Object; usar `npm run preview` para tiempo real
    console.warn("notifyRoom falló", err);
  }
}
