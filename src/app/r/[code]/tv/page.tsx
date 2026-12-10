"use client";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { api, hostKey, movedPosition, useRoom, useStored } from "@/lib/client";
import { RoomClosed } from "@/components/RoomClosed";
import { RoomCode } from "@/components/RoomCode";
import { useToast } from "@/components/Toast";

// Tipos mínimos de la YouTube IFrame API (https://developers.google.com/youtube/iframe_api_reference)
type YTPlayer = {
  loadVideoById(id: string): void;
  playVideo(): void;
  pauseVideo(): void;
  getPlayerState(): number;
  getDuration(): number;
  getCurrentTime(): number;
};
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, opts: object) => YTPlayer };
    onYouTubeIframeAPIReady?: () => void;
  }
}

const PANEL_SECONDS = 30;

// Nombres largos bajan de tamaño en vez de ocupar media pantalla (cortes a 12 y 20 caracteres)
const fit = (text: string, [big, mid, small]: string[]) => {
  const n = Array.from(text).length;
  return n > 20 ? small : n > 12 ? mid : big;
};

function loadYouTubeApi() {
  return new Promise<void>((resolve) => {
    if (window.YT?.Player) return resolve();
    window.onYouTubeIframeAPIReady = () => resolve();
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(s);
  });
}

export default function TvScreen() {
  const code = useParams<{ code: string }>().code.toUpperCase();
  const { state, error, closed } = useRoom(code);
  const token = useStored(hostKey(code));
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [qr, setQr] = useState("");
  const [flashId, setFlashId] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [toast, notify] = useToast("top-6 right-6 max-w-[34rem] text-3xl");
  const playerEl = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const loadedId = useRef<string | null>(null);
  const advancing = useRef(false);

  const playing = state?.queue.find((q) => q.status === "playing");
  const queued = state?.queue.filter((q) => q.status === "queued") ?? [];
  const joinUrl = typeof location === "undefined" ? "" : `${location.origin}/r/${code}`;

  useEffect(() => void (joinUrl && QRCode.toDataURL(joinUrl, { margin: 1, width: 512 }).then(setQr)), [joinUrl]);

  async function advance(finishedId?: string, result: "sung" | "skipped" | "error" = "sung") {
    if (advancing.current || !token) return;
    advancing.current = true;
    try {
      await api(`/api/rooms/${code}/advance`, { body: { finishedId, result }, token });
    } catch (e) {
      // Si falla (red caída), se reintenta: si no, la TV se queda en la canción terminada
      notify(`No se pudo pasar a la siguiente: ${(e as Error).message}. Reintentando…`, true);
      setTimeout(() => advanceRef.current(finishedId, result), 3000);
    } finally {
      advancing.current = false;
    }
  }
  // Los handlers del player se crean una vez; leen siempre la versión actual por ref
  const advanceRef = useRef(advance);
  const playingRef = useRef(playing);
  useEffect(() => {
    advanceRef.current = advance;
    playingRef.current = playing;
  });

  async function start() {
    setStarted(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
    navigator.wakeLock?.request("screen").catch(() => {});
    await loadYouTubeApi();
    player.current = new window.YT!.Player(playerEl.current!, {
      width: "100%",
      height: "100%",
      playerVars: { autoplay: 1, origin: location.origin, rel: 0 },
      events: {
        onStateChange: (e: { data: number }) => {
          if (e.data === 0) advanceRef.current(playingRef.current?.id, "sung"); // ENDED
          setPaused(e.data === 2);
        },
        // 100: borrado/privado, 101/150: no permite embeber → se marca error y se salta
        onError: () => advanceRef.current(playingRef.current?.id, "error"),
        onReady: () => setReady(true),
      },
    });
  }

  // Cargar el video cuando cambia la canción que suena; si no suena nada y hay cola, avanzar.
  useEffect(() => {
    if (!ready || !player.current) return;
    if (playing && loadedId.current !== playing.id) {
      loadedId.current = playing.id;
      player.current.loadVideoById(playing.youtube_id);
    } else if (!playing && queued.length) advance();
  });

  // Tiempo restante para mostrar el panel en los últimos 30 s (getDuration() es 0 hasta tener metadatos)
  useEffect(() => {
    if (!ready) return;
    const t = setInterval(() => {
      const p = player.current;
      const d = p?.getDuration() ?? 0;
      setRemaining(d > 0 ? d - p!.getCurrentTime() : null);
    }, 1000);
    return () => clearInterval(t);
  }, [ready]);

  if (token === undefined) return null;
  if (!token)
    return <p className="p-8 text-2xl">Esta pantalla solo funciona en el navegador donde se creó la sala.</p>;
  // Con la sala ya cargada, un error de red no desmonta el reproductor: se avisa y se sigue reintentando
  if (closed) return <RoomClosed tv />;
  if (error && !state) return <p role="alert" className="p-8 text-2xl text-flare">{error}</p>;
  if (!state) return <p role="status" className="p-16 text-4xl text-dim">Cargando la sala…</p>;

  const endingSoon = !!playing && remaining !== null && remaining < PANEL_SECONDS;
  const expanded = !playing || endingSoon;
  // Mientras suena: barra angosta y vertical con toda la cola y los controles, para darle el foco al video
  const compact = !expanded;

  const move = (i: number, dir: -1 | 1) => {
    const q = queued[i];
    const position = movedPosition(queued, i, dir);
    if (position === null) return;
    api(`/api/rooms/${code}/songs/${q.id}`, { method: "PATCH", body: { position }, token }).then(
      () => (setFlashId(q.id), notify(`${q.nickname} ${dir === -1 ? "sube" : "baja"} al puesto ${i + 1 + dir}`)),
      (e: Error) => notify(`No se pudo mover: ${e.message}`, true),
    );
  };
  const remove = (q: { id: string; title: string; nickname: string }) =>
    api(`/api/rooms/${code}/songs/${q.id}`, { method: "DELETE", token }).then(
      () => notify(`Quitada: ${q.title}`),
      (e: Error) => notify(`No se pudo quitar: ${e.message}`, true),
    );

  const endRoom = () =>
    api(`/api/rooms/${code}`, { method: "DELETE", token }).catch((e: Error) => {
      setConfirmEnd(false);
      notify(`No se pudo terminar la sala: ${e.message}`, true);
    });

  const setLimit = (maxPerPerson: number) =>
    api(`/api/rooms/${code}`, { method: "PATCH", body: { maxPerPerson }, token }).catch((e: Error) => notify(e.message, true));

  const shown = queued;
  // Jerarquía de cartel de festival: la siguiente canción en grande, las demás bajan de tamaño
  const billing = ["text-6xl", "text-5xl", "text-4xl", "text-4xl", "text-4xl"];

  return (
    <main className="flex h-screen w-full overflow-hidden">
      {/* El reproductor no se tapa ni se recorta (políticas de YouTube): el panel va al lado */}
      <section className="relative flex-1 bg-black">
        <div ref={playerEl} className="h-full w-full" />
        {!started && (
          <div className="absolute inset-0 flex flex-col items-start justify-center gap-8 bg-ink p-16">
            <p className="text-2xl text-dim">Esta noche en</p>
            <h1 className={`max-w-5xl font-display leading-[1.05] font-black [overflow-wrap:anywhere] uppercase ${fit(state?.room.name ?? "", ["text-9xl", "text-8xl", "text-7xl"])}`}>
              {state?.room.name ?? "Tu Coro"}
            </h1>
            <button onClick={start} className="rounded-sm bg-flare px-10 py-5 font-display text-4xl font-black text-ink uppercase hover:brightness-110 active:brightness-90">
              Empezar karaoke
            </button>
            <p className="text-xl text-dim">Activa el sonido y la pantalla completa</p>
            <label className="flex items-center gap-3 text-2xl">
              Canciones en cola por persona
              <select value={state?.room.settings.maxPerPerson ?? 0} onChange={(e) => setLimit(Number(e.target.value))}
                className="rounded-sm border border-rule bg-stage px-3 py-2">
                <option value={0}>Sin límite</option>
                {[1, 2, 3, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>
        )}
        {started && !playing && (
          <div className="absolute inset-0 flex flex-col items-start justify-center gap-4 bg-ink p-16">
            <p className="font-display text-8xl leading-none font-black uppercase">Escenario libre</p>
            <p className="text-3xl text-dim">Escanea el código y pide la primera canción</p>
          </div>
        )}
      </section>

      <aside className={`flex flex-col overflow-hidden border-l border-rule bg-stage transition-[width] duration-500 ${expanded ? "w-[38rem] gap-6" : "w-[15rem]"}`}>
        {compact && playing ? (
          <>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            <div>
              <p className="text-lg text-dim">Ahora canta</p>
              <p className="truncate font-display text-3xl leading-[1.05] font-black uppercase" style={{ color: playing.color }}>{playing.nickname}</p>
              <p className="truncate text-lg">{playing.title}</p>
              {started && (
                <div className="mt-2 flex gap-2">
                  <button onClick={() => (paused ? player.current?.playVideo() : player.current?.pauseVideo())}
                    className="flex-1 rounded-sm border border-rule py-1 text-lg hover:border-paper">{paused ? "Reanudar" : "Pausar"}</button>
                  <button onClick={() => advance(playing.id, "skipped")} className="flex-1 rounded-sm border border-rule py-1 text-lg hover:border-paper">Saltar</button>
                </div>
              )}
            </div>

            <p className="border-b border-rule pb-1 text-lg text-dim">Siguientes ({queued.length})</p>
            {queued.length === 0 && <p className="text-lg text-dim">La cola está vacía</p>}
            <ol>
              {queued.map((q, i) => (
                <li key={q.id} className={`flex gap-2 border-b border-rule py-2 ${flashId === q.id ? "flash" : ""}`} onAnimationEnd={() => setFlashId(null)}>
                  <span className="w-6 shrink-0 font-display text-xl font-extrabold text-dim tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <p className="min-w-0 flex-1 truncate font-display text-2xl font-extrabold uppercase" style={{ color: q.color }}>{q.nickname}</p>
                      <button onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Subir ${q.title}`} className="rounded-sm px-1 text-dim hover:text-paper disabled:opacity-20">▲</button>
                      <button onClick={() => move(i, 1)} disabled={i === queued.length - 1} aria-label={`Bajar ${q.title}`} className="rounded-sm px-1 text-dim hover:text-paper disabled:opacity-20">▼</button>
                      <button onClick={() => remove(q)} aria-label={`Quitar ${q.title}`} className="rounded-sm px-1 text-dim hover:text-paper">✕</button>
                    </div>
                    <p className="truncate text-lg">{q.title}</p>
                  </div>
                </li>
              ))}
            </ol>

          </div>
          <div className="shrink-0 p-4 pt-2">
              {confirmEnd ? (
                <div role="group" aria-label="Confirmar fin de la sala" className="flex flex-col gap-2 border border-flare p-2">
                  <p className="text-lg">¿Terminar la sala? Nadie podrá pedir más canciones.</p>
                  <button onClick={endRoom} className="rounded-sm bg-flare py-1 font-display text-xl font-extrabold text-ink uppercase hover:brightness-110">Sí, terminar</button>
                  <button onClick={() => setConfirmEnd(false)} className="rounded-sm border border-rule py-1 text-lg hover:border-paper">Cancelar</button>
              </div>
            ) : (
              <button onClick={() => setConfirmEnd(true)} className="w-full rounded-sm border border-rule py-1 text-lg text-dim hover:border-paper hover:text-paper">
                Terminar sala
              </button>
            )}
          </div>
          </>
        ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-6 pb-0">
          {playing ? (
            <div>
              <p className="text-3xl text-dim">Ahora canta</p>
              <p key={playing.id} className={`telop font-display leading-[1.05] font-black [overflow-wrap:anywhere] uppercase ${fit(playing.nickname, ["text-7xl", "text-6xl", "text-5xl"])}`}
                style={{ "--c": playing.color } as React.CSSProperties}>{playing.nickname}</p>
              <p className="mt-2 line-clamp-2 text-3xl leading-tight">{playing.title}</p>
              {started && (
                <div className="mt-3 flex gap-2">
                  <button onClick={() => (paused ? player.current?.playVideo() : player.current?.pauseVideo())}
                    className="rounded-sm border border-rule px-5 py-2 text-2xl hover:border-paper">{paused ? "Reanudar" : "Pausar"}</button>
                  <button onClick={() => advance(playing.id, "skipped")} className="rounded-sm border border-rule px-5 py-2 text-2xl hover:border-paper">Saltar</button>
                </div>
              )}
            </div>
          ) : (
            <p className="font-display text-4xl font-extrabold uppercase">Nadie en el escenario</p>
          )}

          <div>
            <p className="border-b border-rule pb-2 text-3xl text-dim">Siguientes</p>
            {queued.length === 0 && <p className="py-3 text-3xl text-dim">La cola está vacía</p>}
            <ol>
              {shown.map((q, i) => {
                // Misma señal de turno que el "¡Te toca!" del celular: la fila de quien sube parpadea en los últimos 30 s
                const next = i === 0 && endingSoon;
                const muted = next ? "text-ink" : "text-dim hover:text-paper";
                return (
                <li key={q.id} className={`flex items-center gap-2 border-b border-rule py-2 ${next ? "your-turn rounded-sm px-2 text-ink" : ""} ${flashId === q.id ? "flash" : ""}`}
                  onAnimationEnd={() => setFlashId(null)}>
                  <span className={`w-10 font-display text-3xl font-extrabold tabular-nums ${next ? "" : "text-dim"}`}>{String(i + 1).padStart(2, "0")}</span>
                  <div className="min-w-0 flex-1">
                    {next && <span className="sr-only">Sigue: </span>}
                    <p className={`truncate font-display font-extrabold uppercase ${billing[i] ?? "text-4xl"}`} style={next ? undefined : { color: q.color }}>{q.nickname}</p>
                    <p className="line-clamp-1 text-3xl leading-tight">{q.title}</p>
                  </div>
                  <button onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Subir ${q.title}`} className={`rounded-sm p-1 text-xl disabled:opacity-20 ${muted}`}>▲</button>
                  <button onClick={() => move(i, 1)} disabled={i === queued.length - 1} aria-label={`Bajar ${q.title}`} className={`rounded-sm p-1 text-xl disabled:opacity-20 ${muted}`}>▼</button>
                  <button onClick={() => remove(q)} aria-label={`Quitar ${q.title}`} className={`rounded-sm p-1 text-xl ${muted}`}>✕</button>
                </li>
                );
              })}
            </ol>
            {queued.length > shown.length && <p className="mt-2 text-3xl text-dim">y {queued.length - shown.length} más</p>}
          </div>

          {/* Confirmación en dos pasos: terminar la sala no se puede deshacer */}
          {confirmEnd ? (
            <div role="group" aria-label="Confirmar fin de la sala" className="flex flex-wrap items-center gap-3 border border-flare p-3">
              <p className="w-full text-2xl">¿Terminar la sala? Nadie podrá pedir más canciones.</p>
              <button onClick={endRoom} className="rounded-sm bg-flare px-5 py-2 font-display text-2xl font-extrabold text-ink uppercase hover:brightness-110">Sí, terminar</button>
              <button onClick={() => setConfirmEnd(false)} className="rounded-sm border border-rule px-5 py-2 text-2xl hover:border-paper">Cancelar</button>
            </div>
          ) : (
            <button onClick={() => setConfirmEnd(true)} className="self-start rounded-sm border border-rule px-5 py-2 text-2xl text-dim hover:border-paper hover:text-paper">
              Terminar sala
            </button>
          )}
        </div>
        )}

        {/* Talón de entrada: la línea perforada separa el programa de la invitación */}
        <div className={`flex shrink-0 gap-5 border-t-2 border-dashed border-rule bg-ink ${compact ? "flex-col items-center p-4" : "items-center p-6"}`}>
          {qr && <img src={qr} alt={`QR para unirse a la sala ${code}`} width={512} height={512} className={`shrink-0 rounded-sm bg-white ${expanded ? "w-60" : "w-48"}`} />}
          <div className={`flex min-w-0 flex-col gap-3 ${compact ? "items-center text-center" : ""}`}>
            {!compact && <p className="font-display text-4xl leading-none font-black uppercase">Súbete al cartel</p>}
            <RoomCode code={code} size={expanded ? "xl" : compact ? "md" : "lg"} />
            <p className={`break-all text-dim ${compact ? "text-lg" : "text-2xl"}`}>{joinUrl.replace(/^https?:\/\//, "")}</p>
          </div>
        </div>
      </aside>
      {error && (
        <p role="alert" className="fixed inset-x-0 top-0 z-50 bg-flare p-3 text-center text-2xl font-semibold text-ink">Sin conexión con la sala, reintentando…</p>
      )}
      {toast}
    </main>
  );
}
