import { cleanText, env, fail, json, notifyRoom, randomToken, sha256 } from "@/lib/server";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // sin I ni O para que se pueda dictar

function roomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export async function POST(req: Request) {
  const { name } = (await req.json().catch(() => ({}))) as { name?: string };
  const e = await env();
  const hostToken = randomToken();
  const now = Date.now();
  for (let i = 0; i < 5; i++) {
    const code = roomCode();
    const id = crypto.randomUUID();
    try {
      await e.DB.prepare(
        "INSERT INTO rooms (id, code, name, host_token_hash, created_at, last_activity) VALUES (?, ?, ?, ?, ?, ?)",
      )
        .bind(id, code, cleanText(name, 60) || null, await sha256(hostToken), now, now)
        .run();
      await notifyRoom(e, { id, code }); // programa el cierre por inactividad aunque nadie pida nada
      return json({ code, hostToken }, 201);
    } catch (err) {
      if (!String(err).includes("UNIQUE")) throw err;
    }
  }
  return fail("No se pudo generar un código de sala", 500);
}
