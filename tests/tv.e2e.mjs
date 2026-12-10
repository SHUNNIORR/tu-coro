// Prueba de punta a punta de la pantalla del host (TV) y del invitado, con Chrome sin ventana y sin sonido.
// Requiere el servidor corriendo (`npm run preview`) y Google Chrome instalado. Ejecutar: `npm run test:e2e`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:8787";
const VIDEO_A = "https://youtu.be/dQw4w9WgXcQ";
const VIDEO_B = "https://www.youtube.com/watch?v=9bZkp7q19f0";
const VIDEO_C = "https://youtu.be/kJQP7kiw5Fk";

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

const api = async (path, { method, body, token } = {}) => {
  const res = await fetch(BASE + path, {
    method: method ?? (body ? "POST" : "GET"),
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body && JSON.stringify(body),
  });
  return res.json();
};
const sql = (command) =>
  execFileSync("npx", ["wrangler", "d1", "execute", "tu-coro-db", "--local", "--json", "--command", command], { encoding: "utf8" });
async function waitFor(fn, ms = 20000, what = "condición") {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timeout esperando ${what}`);
    await new Promise((r) => setTimeout(r, 300));
  }
}
const playingOf = async (code) => (await api(`/api/rooms/${code}`)).queue.find((q) => q.status === "playing");
// Manda un comando a la IFrame API del reproductor (mismo protocolo que usa la librería de YouTube)
const ytCommand = (page, func, args = []) =>
  page.evaluate(([func, args]) => {
    document.querySelector("iframe").contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  }, [func, args]);

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio", "--autoplay-policy=no-user-gesture-required"] });
const tvCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const tv = await tvCtx.newPage();

// ---------- Crear sala y arrancar la TV ----------
await tv.goto(BASE);
await tv.getByLabel("Nombre de la sala (opcional)").fill("E2E");
await tv.getByRole("button", { name: "Crear sala" }).click();
await tv.waitForURL(/\/r\/[A-Z]{6}\/tv$/);
const code = tv.url().match(/\/r\/([A-Z]{6})\/tv/)[1];
const hostToken = await tv.evaluate((c) => localStorage.getItem(`karaoke:host:${c}`), code);
const aside = tv.locator("aside");

await test("la TV muestra QR con la URL de la sala y el código", async () => {
  await tv.getByAltText(`QR para unirse a la sala ${code}`).waitFor();
  assert.ok((await aside.textContent()).includes(`/r/${code}`));
});

await test("otra persona que abre /tv sin ser host no controla nada", async () => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(`${BASE}/r/${code}/tv`);
  await p.getByText("Esta pantalla solo funciona en el navegador donde se creó la sala").waitFor();
  await ctx.close();
});

await tv.getByRole("button", { name: "Empezar karaoke" }).click();

await test("cola vacía: la TV espera y el panel lateral está expandido", async () => {
  await tv.getByText("Escenario libre", { exact: true }).waitFor();
  assert.match(await aside.getAttribute("class"), /w-\[38rem\]/);
});

// ---------- Invitado desde el "celular" ----------
const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
const phone = await phoneCtx.newPage();
await phone.goto(`${BASE}/r/${code.toLowerCase()}`); // el código escrito en minúsculas también sirve

await test("invitado se une solo con nickname y ve el estado vacío", async () => {
  await phone.getByLabel("Tu nombre en el cartel").fill("Ana");
  await phone.getByRole("button", { name: "Entrar a la sala" }).click();
  await phone.getByText("Hola, Ana").waitFor();
  await phone.getByText(/Escenario libre/).waitFor();
});

await test("al agregar con la cola vacía, la TV arranca sola esa canción", async () => {
  await phone.getByLabel(/Pide una canción/).fill(VIDEO_A);
  await phone.getByRole("button", { name: "Agregar" }).click();
  const playing = await waitFor(() => playingOf(code), 15000, "que suene la canción");
  assert.equal(playing.youtube_id, "dQw4w9WgXcQ");
  await aside.getByText("Ahora canta").waitFor();
  await phone.getByText("Sonando en estos momentos...").waitFor();
  await phone.locator("section", { hasText: "Sonando" }).getByText("Ana").waitFor();
});

await test("el video realmente se reproduce (el panel se achica al conocer la duración)", async () => {
  await waitFor(async () => /w-\[15rem\]/.test(await aside.getAttribute("class")), 20000, "duración del video");
});

await test("mientras suena, la barra angosta muestra toda la cola y los controles", async () => {
  await aside.getByRole("button", { name: "Saltar" }).waitFor();
  await aside.getByRole("button", { name: "Terminar sala" }).waitFor();
});

await test("un video con embed bloqueado también se rechaza desde el celular", async () => {
  await phone.getByLabel(/Pide una canción/).fill("https://youtu.be/KsYPqZZWF7o?si=x");
  await phone.getByRole("button", { name: "Agregar" }).click();
  await phone.getByText(/no permite reproducirse fuera de YouTube/).waitFor();
});

await test("'te toca en' y la cola se actualizan en vivo en TV y celular", async () => {
  const juan = await api(`/api/rooms/${code}/join`, { body: { nickname: "Juan" } });
  await api(`/api/rooms/${code}/songs`, { body: { url: VIDEO_B }, token: juan.token });
  await phone.getByLabel(/Pide una canción/).fill(VIDEO_C);
  await phone.getByRole("button", { name: "Agregar" }).click();
  await phone.getByText("Te toca en 2").waitFor();
  await aside.getByText("Juan").waitFor();
  assert.equal(await aside.locator("ol li").count(), 2);
});

await test("panel de los últimos 30 s: se expande cerca del final", async () => {
  // Rick Astley dura 3:33; saltamos a 25 s del final
  await ytCommand(tv, "seekTo", [188, true]);
  await waitFor(async () => /w-\[38rem\]/.test(await aside.getAttribute("class")), 8000, "panel expandido");
  assert.match(await aside.locator("ol li").first().getAttribute("class"), /your-turn/); // la fila de quien sigue parpadea
});

await test("al terminar el video, la TV pasa sola a la siguiente (orden de llegada)", async () => {
  const next = await waitFor(async () => {
    const p = await playingOf(code);
    return p && p.youtube_id !== "dQw4w9WgXcQ" && p;
  }, 45000, "siguiente canción");
  assert.equal(next.nickname, "Juan");
  await phone.getByText("¡Te toca en la siguiente!").waitFor();
});

await test("un video que falla al reproducirse se marca como error y se salta solo", async () => {
  // Se mete directo en D1 (saltando la validación) para simular un video que se bloqueó después de encolarlo
  sql(`INSERT INTO queue_items (id, room_id, participant_id, youtube_id, title, position, added_at)
       SELECT 'e2e-blocked-${code}', r.id, p.id, 'KsYPqZZWF7o', 'Video bloqueado', 
              (SELECT MIN(position) FROM queue_items WHERE room_id = r.id AND status = 'queued') - 0.5, 0
       FROM rooms r JOIN participants p ON p.room_id = r.id WHERE r.code = '${code}' AND p.nickname = 'Juan'`);
  await tv.getByRole("button", { name: "Saltar" }).click();
  const next = await waitFor(async () => {
    const p = await playingOf(code);
    return p && p.youtube_id === "kJQP7kiw5Fk" && p;
  }, 20000, "que salte el video bloqueado");
  assert.equal(next.nickname, "Ana");
  assert.match(sql(`SELECT status FROM queue_items WHERE id = 'e2e-blocked-${code}'`), /"status": "error"/);
});

await test("el host reordena desde la TV", async () => {
  const juan2 = await api(`/api/rooms/${code}/join`, { body: { nickname: "Carla" } });
  await api(`/api/rooms/${code}/songs`, { body: { url: VIDEO_A }, token: juan2.token });
  await phone.getByLabel(/Pide una canción/).fill(VIDEO_B);
  await phone.getByRole("button", { name: "Agregar" }).click();
  await aside.locator("ol li").nth(1).getByText("Ana").waitFor();
  await aside.locator("ol li").nth(1).getByRole("button", { name: "Subir" }).click();
  await tv.getByText(/sube al puesto 1/).waitFor();
  await aside.locator("ol li").nth(0).getByText("Ana").waitFor();
  await phone.getByText("¡Te toca en la siguiente!").waitFor();
});

await test("el invitado quita su canción y desaparece en la TV", async () => {
  await phone.getByRole("button", { name: /^Quitar/ }).click();
  await phone.getByText(/^Quitada:/).waitFor();
  await waitFor(async () => (await aside.locator("ol li").count()) === 1, 5000, "que se quite");
});

await test("si el host cierra y vuelve a abrir la TV, retoma la canción que sonaba", async () => {
  const before = await playingOf(code);
  await tv.reload();
  await tv.getByRole("button", { name: "Empezar karaoke" }).click();
  await aside.getByText("Ahora canta").waitFor();
  await waitFor(async () => /w-\[15rem\]/.test(await aside.getAttribute("class")), 20000, "que cargue el video");
  assert.equal((await playingOf(code)).id, before.id);
});

await test("token de invitado inválido: vuelve a pedir nickname en vez de quedarse trabado", async () => {
  await phone.evaluate((c) => localStorage.setItem(`karaoke:guest:${c}`, JSON.stringify({ id: "x", token: "viejo", nickname: "Fantasma" })), code);
  await phone.reload();
  await phone.getByLabel(/Pide una canción/).fill(VIDEO_A);
  await phone.getByRole("button", { name: "Agregar" }).click();
  await phone.getByLabel("Tu nombre en el cartel").waitFor();
});

if (process.env.RESTART_CMD) {
  await test("reconexión: si se cae el servidor, la TV vuelve a recibir cambios sola", async () => {
    execFileSync("sh", ["-c", process.env.RESTART_CMD], { stdio: "ignore" });
    await waitFor(() => fetch(BASE).then((r) => r.ok), 60000, "servidor arriba");
    const pepe = await api(`/api/rooms/${code}/join`, { body: { nickname: "Pepe" } });
    await api(`/api/rooms/${code}/songs`, { body: { url: VIDEO_C }, token: pepe.token });
    await aside.getByText("Pepe").waitFor({ timeout: 15000 });
  });
}

await test("el host termina la sala con confirmación; TV y celular muestran el cierre", async () => {
  // la prueba anterior dejó al celular en la pantalla de nickname: vuelve a entrar
  await phone.getByLabel(/nombre/i).fill("Ana otra vez");
  await phone.getByRole("button", { name: "Entrar a la sala" }).click();
  await phone.getByText(/Hola, Ana otra vez/i).waitFor();
  await aside.getByRole("button", { name: "Terminar sala" }).click();
  await aside.getByRole("button", { name: "Cancelar" }).click(); // cancelar no cierra nada
  assert.equal((await fetch(`${BASE}/api/rooms/${code}`)).status, 200);
  await aside.getByRole("button", { name: "Terminar sala" }).click();
  await aside.getByRole("button", { name: "Sí, terminar" }).click();
  await tv.getByText("Se acabó").waitFor();
  await phone.getByText("Se acabó").waitFor({ timeout: 10000 }); // le llega por WebSocket, sin recargar
  assert.equal((await fetch(`${BASE}/api/rooms/${code}`)).status, 410);
  // alguien que llega tarde con el QR no puede unirse
  const late = await phoneCtx.newPage();
  await late.goto(`${BASE}/r/${code}`);
  await late.evaluate((c) => localStorage.removeItem(`karaoke:guest:${c}`), code);
  await late.reload();
  await late.getByLabel(/nombre/i).fill("Tarde");
  await late.getByRole("button", { name: "Entrar a la sala" }).click();
  await late.getByRole("alert").getByText(/cerró/).waitFor();
});

await test("una sala con más de 2 h sin actividad se cierra sola al abrirla", async () => {
  const r = await api("/api/rooms", { body: {} });
  sql(`UPDATE rooms SET last_activity = ${Date.now() - 2 * 60 * 60 * 1000 - 1000} WHERE code = '${r.code}'`);
  // La pantalla de cierre ya la cubre la prueba de "terminar sala"; aquí basta con que el servidor la dé por cerrada
  assert.equal((await fetch(`${BASE}/api/rooms/${r.code}`)).status, 410);
});

await browser.close();
console.log(`\n${passed} OK, ${failed.length} fallidas`);
process.exit(failed.length ? 1 : 0);
