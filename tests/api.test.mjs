// Casos límite de la API. Requiere el servidor corriendo: `npm run preview` (o wrangler dev) y luego `npm run test:api`.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:8787";
const OK_VIDEO = "https://youtu.be/dQw4w9WgXcQ"; // embebible
const OK_VIDEO_2 = "https://www.youtube.com/watch?v=9bZkp7q19f0";
const OK_VIDEO_3 = "https://youtube.com/shorts/kJQP7kiw5Fk";
const BLOCKED_VIDEO = "https://youtu.be/KsYPqZZWF7o?si=VvCVRuTbOCKSvod7"; // Sing King, embed desactivado
const MISSING_VIDEO = "https://youtu.be/aaaaaaaaaaa"; // no existe

let passed = 0;
const failed = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("✓", name);
  } catch (err) {
    failed.push(name);
    console.log("✗", name, "\n   ", err.message.split("\n").slice(0, 4).join(" "));
    // En GitHub Actions la falla aparece como anotación en el resumen de la corrida
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=${name}::${err.message.split("\n").slice(0, 4).join(" ")}`);
  }
}

async function call(path, { method, body, token, raw } = {}) {
  const res = await fetch(BASE + path, {
    method: method ?? (body !== undefined || raw !== undefined ? "POST" : "GET"),
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

const newRoom = async (name) => (await call("/api/rooms", { body: { name } })).data;
const join = (code, nickname) => call(`/api/rooms/${code}/join`, { body: { nickname } });
const add = (code, token, url) => call(`/api/rooms/${code}/songs`, { body: { url }, token });
const state = async (code) => (await call(`/api/rooms/${code}`)).data;
const advance = (code, token, body = {}) => call(`/api/rooms/${code}/advance`, { body, token });
const order = (s) => s.queue.map((q) => `${q.nickname}:${q.status}`);

function openSocket(code) {
  const ws = new WebSocket(`${BASE.replace(/^http/, "ws")}/ws/${code}`);
  const msgs = [];
  ws.onmessage = (e) => msgs.push(e.data);
  return new Promise((resolve, reject) => {
    ws.onopen = () => resolve({ ws, msgs });
    ws.onerror = reject;
  });
}
const tick = (ms = 300) => new Promise((r) => setTimeout(r, ms));

// ---------- Salas ----------
const room = await newRoom("Prueba casos límite");

await test("crear sala devuelve código de 6 letras sin I ni O y token de host", async () => {
  assert.match(room.code, /^[A-HJ-NP-Z]{6}$/);
  assert.equal(room.hostToken.length, 48);
});

await test("crear sala sin body o con JSON roto también funciona", async () => {
  assert.equal((await call("/api/rooms", { raw: "{no-json" })).status, 201);
});

await test("sala inexistente da 404 en GET, join y songs", async () => {
  assert.equal((await call("/api/rooms/ZZZZZZ")).status, 404);
  assert.equal((await join("ZZZZZZ", "Ana")).status, 404);
  assert.equal((await add("ZZZZZZ", "x", OK_VIDEO)).status, 404);
});

await test("el código en minúsculas encuentra la sala", async () => {
  assert.equal((await call(`/api/rooms/${room.code.toLowerCase()}`)).status, 200);
});

// ---------- Unirse ----------
const ana = (await join(room.code, "Ana")).data;
const juan = (await join(room.code, "Juan")).data;
const carla = (await join(room.code, "Carla")).data;

await test("nickname vacío o solo espacios se rechaza", async () => {
  assert.equal((await join(room.code, "")).status, 400);
  assert.equal((await join(room.code, "    ")).status, 400);
  assert.equal((await join(room.code, undefined)).status, 400);
});

await test("nickname repetido da 409, también con otras mayúsculas o espacios", async () => {
  assert.equal((await join(room.code, "Ana")).status, 409);
  assert.equal((await join(room.code, "  Ana  ")).status, 409);
  assert.equal((await join(room.code, "ANA")).status, 409);
  assert.equal((await join(room.code, "ana")).status, 409);
});

await test("nickname largo se corta a 24 caracteres sin romper emojis", async () => {
  const r = await join(room.code, "🎤".repeat(30));
  assert.equal(r.status, 201);
  assert.equal(Array.from(r.data.nickname).length, 24);
  assert.ok(!r.data.nickname.includes("�"));
  assert.equal(r.data.nickname, "🎤".repeat(24));
});

await test("nickname con tildes se conserva y las marcas sueltas (zalgo) se quitan", async () => {
  assert.equal((await join(room.code, "Ñandú Íñigo")).data.nickname, "Ñandú Íñigo");
  assert.equal((await join(room.code, "N\u0303o\u0301")).data.nickname, "Ñó"); // tildes como marcas separadas se unen
  assert.equal((await join(room.code, "Z\u0337a\u0336l\u0335g\u0334o")).data.nickname, "Zalgo");
  assert.equal((await join(room.code, "  Mi   Voz  ")).data.nickname, "Mi Voz");
  assert.equal((await join(room.code, "❤\uFE0F Amor")).data.nickname, "❤\uFE0F Amor");
});

await test("nombre de sala se corta a 60 caracteres sin romper emojis", async () => {
  const r = await newRoom("x".repeat(59) + "🎤🎤");
  assert.equal((await state(r.code)).room.name, "x".repeat(59) + "🎤");
});

await test("nickname con HTML se guarda como texto (React lo escapa)", async () => {
  const r = await join(room.code, "<b>x</b>");
  assert.equal(r.status, 201);
  assert.equal(r.data.nickname, "<b>x</b>");
});

// ---------- Agregar canciones ----------
await test("sin token o con token inventado no se puede agregar", async () => {
  assert.equal((await add(room.code, undefined, OK_VIDEO)).status, 401);
  assert.equal((await add(room.code, "inventado", OK_VIDEO)).status, 401);
});

await test("links inválidos se rechazan con 400", async () => {
  for (const url of ["hola", "", "https://vimeo.com/123", "https://www.youtube.com/playlist?list=PL123", "https://evil.com/watch?v=dQw4w9WgXcQ"])
    assert.equal((await add(room.code, ana.token, url)).status, 400, url);
  assert.equal((await call(`/api/rooms/${room.code}/songs`, { raw: "{no-json", token: ana.token })).status, 400);
});

await test("video con embed bloqueado se rechaza con mensaje claro", async () => {
  const r = await add(room.code, ana.token, BLOCKED_VIDEO);
  assert.equal(r.status, 400);
  assert.match(r.data.error, /no permite reproducirse fuera de YouTube/);
});

await test("video inexistente se rechaza", async () => {
  const r = await add(room.code, ana.token, MISSING_VIDEO);
  assert.equal(r.status, 400);
  assert.match(r.data.error, /No encontramos/);
});

await test("cola estrictamente por orden de llegada: Juan, Carla, Juan", async () => {
  assert.equal((await add(room.code, juan.token, OK_VIDEO)).status, 201);
  assert.equal((await add(room.code, carla.token, OK_VIDEO_2)).status, 201);
  assert.equal((await add(room.code, juan.token, OK_VIDEO_3)).status, 201); // link de shorts
  assert.deepEqual(order(await state(room.code)), ["Juan:queued", "Carla:queued", "Juan:queued"]);
});

await test("agregar en paralelo no deja posiciones repetidas ni pierde canciones", async () => {
  const r = await newRoom("Paralelo");
  const people = await Promise.all(["A", "B", "C", "D", "E", "F"].map(async (n) => (await join(r.code, n)).data));
  const res = await Promise.all(people.map((p) => add(r.code, p.token, OK_VIDEO)));
  assert.ok(res.every((x) => x.status === 201));
  const s = await state(r.code);
  assert.equal(s.queue.length, 6);
  assert.equal(new Set(s.queue.map((q) => q.position)).size, 6, "posiciones repetidas");
});

// ---------- Permisos ----------
await test("solo el host avanza la cola", async () => {
  assert.equal((await advance(room.code, ana.token)).status, 403);
  assert.equal((await advance(room.code, undefined)).status, 403);
  assert.equal((await advance(room.code, room.hostToken, { result: "hackeado" })).status, 400);
});

await test("avanzar pone a sonar la primera de la cola", async () => {
  assert.equal((await advance(room.code, room.hostToken)).status, 200);
  assert.deepEqual(order(await state(room.code)), ["Juan:playing", "Carla:queued", "Juan:queued"]);
});

await test("avanzar dos veces seguidas (doble ENDED) no se salta una canción", async () => {
  const playing = (await state(room.code)).queue[0];
  await Promise.all([
    advance(room.code, room.hostToken, { finishedId: playing.id }),
    advance(room.code, room.hostToken, { finishedId: playing.id }),
  ]);
  assert.deepEqual(order(await state(room.code)), ["Carla:playing", "Juan:queued"]);
  // un advance con un id viejo tampoco mueve nada
  await advance(room.code, room.hostToken, { finishedId: playing.id });
  assert.deepEqual(order(await state(room.code)), ["Carla:playing", "Juan:queued"]);
});

const s1 = await state(room.code);
const carlaPlaying = s1.queue[0];
const juanQueued = s1.queue[1];

await test("un invitado no puede quitar canciones ajenas ni la que está sonando", async () => {
  assert.equal((await call(`/api/rooms/${room.code}/songs/${juanQueued.id}`, { method: "DELETE", token: carla.token })).status, 403);
  assert.equal((await call(`/api/rooms/${room.code}/songs/${carlaPlaying.id}`, { method: "DELETE", token: carla.token })).status, 403);
  assert.equal((await call(`/api/rooms/${room.code}/songs/${juanQueued.id}`, { method: "DELETE" })).status, 401);
});

await test("un invitado no puede reordenar", async () => {
  assert.equal((await call(`/api/rooms/${room.code}/songs/${juanQueued.id}`, { method: "PATCH", body: { position: -5 }, token: juan.token })).status, 403);
});

await test("reordenar valida la posición", async () => {
  for (const position of [null, "1", undefined])
    assert.equal((await call(`/api/rooms/${room.code}/songs/${juanQueued.id}`, { method: "PATCH", body: { position }, token: room.hostToken })).status, 400);
});

await test("el host reordena y la canción nueva igual va al final", async () => {
  await add(room.code, ana.token, OK_VIDEO);
  await add(room.code, carla.token, OK_VIDEO_2);
  let q = (await state(room.code)).queue.filter((x) => x.status === "queued"); // Juan, Ana, Carla
  assert.equal((await call(`/api/rooms/${room.code}/songs/${q[2].id}`, { method: "PATCH", body: { position: q[0].position - 1 }, token: room.hostToken })).status, 200);
  await add(room.code, juan.token, OK_VIDEO_3);
  assert.deepEqual(order(await state(room.code)), ["Carla:playing", "Carla:queued", "Juan:queued", "Ana:queued", "Juan:queued"]);
});

await test("un invitado quita su propia canción y el host cualquiera", async () => {
  const q = (await state(room.code)).queue.filter((x) => x.status === "queued"); // Carla, Juan, Ana, Juan
  assert.equal((await call(`/api/rooms/${room.code}/songs/${q[2].id}`, { method: "DELETE", token: ana.token })).status, 200);
  assert.equal((await call(`/api/rooms/${room.code}/songs/${q[0].id}`, { method: "DELETE", token: room.hostToken })).status, 200);
  assert.deepEqual(order(await state(room.code)), ["Carla:playing", "Juan:queued", "Juan:queued"]);
  // quitar dos veces la misma no rompe nada
  assert.equal((await call(`/api/rooms/${room.code}/songs/${q[2].id}`, { method: "DELETE", token: ana.token })).status, 403);
});

await test("cola vacía: avanzar termina la actual y no falla", async () => {
  let s = await state(room.code);
  while (s.queue.length) {
    assert.equal((await advance(room.code, room.hostToken, { finishedId: s.queue[0].id })).status, 200);
    s = await state(room.code);
  }
  assert.equal((await advance(room.code, room.hostToken)).status, 200);
  assert.deepEqual(s.queue, []);
});

// ---------- Varias salas y tiempo real ----------
await test("las salas están aisladas: tokens, colas y avisos por WebSocket", async () => {
  const other = await newRoom("Otra");
  const sockA = await openSocket(room.code);
  const sockB = await openSocket(other.code);
  const bob = (await join(other.code, "Ana")).data; // mismo nickname en otra sala: permitido
  assert.ok(bob?.token);
  assert.equal((await add(other.code, ana.token, OK_VIDEO)).status, 401, "token de otra sala");
  assert.equal((await advance(other.code, room.hostToken)).status, 403, "host de otra sala");
  assert.equal((await add(other.code, bob.token, OK_VIDEO)).status, 201);
  await tick();
  assert.equal(sockA.msgs.length, 0, "la sala A recibió avisos de la B");
  assert.ok(sockB.msgs.includes(JSON.stringify({ type: "changed" })));
  assert.equal((await state(room.code)).queue.length, 0);
  sockA.ws.close();
  sockB.ws.close();
});

await test("WebSocket: ping recibe pong y rutas inválidas no conectan", async () => {
  const { ws, msgs } = await openSocket(room.code);
  ws.send("ping");
  await tick();
  assert.deepEqual(msgs, ["pong"]);
  ws.close();
  assert.notEqual((await fetch(`${BASE}/ws/abc`)).status, 101);
});

// ---------- Terminar la sala ----------
await test("solo el host termina la sala; después nadie entra ni agrega y el GET da 410", async () => {
  const r = await newRoom("Para cerrar");
  const guest = (await join(r.code, "Ana")).data;
  await add(r.code, guest.token, OK_VIDEO);
  const sock = await openSocket(r.code);
  const end = (token) => call(`/api/rooms/${r.code}`, { method: "DELETE", token });
  assert.equal((await end(guest.token)).status, 403);
  assert.equal((await end(undefined)).status, 403);
  assert.equal((await end(room.hostToken)).status, 403, "host de otra sala");
  assert.equal((await end(r.hostToken)).status, 200);
  await tick();
  assert.ok(sock.msgs.includes(JSON.stringify({ type: "changed" })), "avisa por WebSocket");
  sock.ws.close();
  const after = await call(`/api/rooms/${r.code}`);
  assert.equal(after.status, 410);
  assert.match(after.data.error, /terminó/);
  assert.equal((await join(r.code, "Beto")).status, 404);
  assert.equal((await add(r.code, guest.token, OK_VIDEO)).status, 404);
  assert.equal((await advance(r.code, r.hostToken)).status, 404);
  assert.equal((await end(r.hostToken)).status, 404, "terminar dos veces");
  assert.equal((await call("/api/rooms/ZZZZZZ")).status, 404, "una sala inexistente sigue dando 404");
});

// ---------- Fase 2: nickname/color, límite, búsqueda ----------
await test("el invitado cambia nickname y color; respeta duplicados y colores válidos", async () => {
  const r = await newRoom("Perfil");
  const ana = (await join(r.code, "Ana")).data;
  await join(r.code, "Beto");
  const edit = (body, token = ana.token) => call(`/api/rooms/${r.code}/join`, { method: "PATCH", body, token });
  assert.equal((await edit({ nickname: "La Voz", color: "#22c55e" })).status, 200);
  assert.equal((await edit({ nickname: "beto" })).status, 409);
  assert.equal((await edit({ color: "red" })).status, 400);
  assert.equal((await edit({ nickname: "  " })).status, 400);
  assert.equal((await edit({ nickname: "X" }, "malo")).status, 401);
  await add(r.code, ana.token, OK_VIDEO);
  const q = (await state(r.code)).queue[0];
  assert.deepEqual([q.nickname, q.color], ["La Voz", "#22c55e"], "la cola muestra el nombre y color nuevos");
});

await test("límite por persona: solo el host lo cambia y cuenta solo las que esperan", async () => {
  const r = await newRoom("Límite");
  const ana = (await join(r.code, "Ana")).data;
  const limit = (maxPerPerson, token = r.hostToken) => call(`/api/rooms/${r.code}`, { method: "PATCH", body: { maxPerPerson }, token });
  assert.equal((await limit(1, ana.token)).status, 403);
  assert.equal((await limit(-1)).status, 400);
  assert.equal((await limit(1.5)).status, 400);
  assert.equal((await limit(1)).status, 200);
  assert.equal((await state(r.code)).room.settings.maxPerPerson, 1);
  assert.equal((await add(r.code, ana.token, OK_VIDEO)).status, 201);
  const over = await add(r.code, ana.token, OK_VIDEO_2);
  assert.equal(over.status, 409);
  assert.match(over.data.error, /Ya tienes 1 canción/);
  await advance(r.code, r.hostToken); // la suya pasa a sonar: ya puede pedir otra
  assert.equal((await add(r.code, ana.token, OK_VIDEO_2)).status, 201);
  assert.equal((await limit(0)).status, 200);
  assert.equal((await add(r.code, ana.token, OK_VIDEO_3)).status, 201, "0 = sin límite");
});

await test("la búsqueda pide estar en la sala y al menos 2 letras", async () => {
  const r = await newRoom("Búsqueda");
  const ana = (await join(r.code, "Ana")).data;
  assert.equal((await call(`/api/rooms/${r.code}/search?q=queen`)).status, 401);
  assert.equal((await call(`/api/rooms/${r.code}/search?q=q`, { token: ana.token })).status, 400);
  const res = await call(`/api/rooms/${r.code}/search?q=queen`, { token: ana.token });
  assert.ok([200, 503].includes(res.status), "200 con key o caché; 503 sin key");
  if (res.status === 200) assert.ok(Array.isArray(res.data.results));
});

await test("salir de la sala quita sus canciones en espera, invalida el token y libera el nickname", async () => {
  const r = await newRoom("Salir");
  const ana = (await join(r.code, "Ana")).data;
  const beto = (await join(r.code, "Beto")).data;
  await add(r.code, ana.token, OK_VIDEO);
  await advance(r.code, r.hostToken); // la de Ana suena
  await add(r.code, ana.token, OK_VIDEO_2);
  await add(r.code, beto.token, OK_VIDEO_3);
  const leave = (token) => call(`/api/rooms/${r.code}/join`, { method: "DELETE", token });
  assert.equal((await leave("malo")).status, 401);
  assert.equal((await leave(ana.token)).status, 200);
  assert.deepEqual(order(await state(r.code)), ["Ana (salió):playing", "Beto:queued"], "la que suena sigue, la que esperaba se quita");
  assert.equal((await add(r.code, ana.token, OK_VIDEO)).status, 401, "el token ya no sirve");
  assert.equal((await leave(ana.token)).status, 401);
  const again = await join(r.code, "Ana");
  assert.equal(again.status, 201, "puede volver a entrar con el mismo nombre");
  assert.equal((await leave(again.data.token)).status, 200);
  assert.equal((await join(r.code, "ana")).status, 201, "y salir otra vez no choca con el primer 'Ana (salió)'");
});

await test("videos de más de 10 minutos se rechazan (solo con API key de YouTube)", async () => {
  // La duración sale de videos.list: sin key (como en CI) no se revisa
  const hasKey = !process.env.BASE && existsSync(".dev.vars") && /^YOUTUBE_API_KEY=.+/m.test(readFileSync(".dev.vars", "utf8"));
  const r = await newRoom("Largos");
  const ana = (await join(r.code, "Ana")).data;
  const res = await add(r.code, ana.token, "https://youtu.be/dDYzUqUpbQU"); // Queen en Live Aid, 25 min
  if (!hasKey) return assert.equal(res.status, 201);
  assert.equal(res.status, 400);
  assert.match(res.data.error, /dura 25 minutos/);
  assert.equal((await add(r.code, ana.token, OK_VIDEO)).status, 201, "una canción normal entra");
});

console.log(`\n${passed} OK, ${failed.length} fallidas`);
process.exit(failed.length ? 1 : 0);
