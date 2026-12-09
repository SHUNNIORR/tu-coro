"use client";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { api, hostKey, movedPosition, useRoom, useStored } from "@/lib/client";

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
  const { state, error } = useRoom(code);
  const token = useStored(hostKey(code));
  const [started, setStarted] = useState(false);
  const [ready, setReady] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [qr, setQr] = useState("");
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
    return <p className="p-8 text-xl">Esta pantalla solo funciona en el navegador donde se creó la sala.</p>;
  if (error) return <p role="alert" className="p-8 text-xl text-red-400">{error}</p>;

  const expanded = !playing || (remaining !== null && remaining < PANEL_SECONDS);

  const move = (i: number, dir: -1 | 1) => {
    const position = movedPosition(queued, i, dir);
    if (position !== null) api(`/api/rooms/${code}/songs/${queued[i].id}`, { method: "PATCH", body: { position }, token });
  };
  const remove = (id: string) => api(`/api/rooms/${code}/songs/${id}`, { method: "DELETE", token });

  return (
    <main className="flex h-screen w-full overflow-hidden">
      {/* El reproductor no se tapa ni se recorta (políticas de YouTube): el panel va al lado */}
      <section className="relative flex-1 bg-black">
        <div ref={playerEl} className="h-full w-full" />
        {!started && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-6">
            <h1 className="text-4xl font-bold">{state?.room.name ?? "Karaoke"}</h1>
            <button onClick={start} className="rounded-2xl bg-pink-600 px-10 py-5 text-2xl font-bold">
              Empezar karaoke
            </button>
            <p className="text-neutral-400">Activa el sonido y la pantalla completa</p>
          </div>
        )}
        {started && !playing && (
          <p className="absolute inset-x-0 top-1/2 text-center text-3xl text-neutral-400">Esperando canciones…</p>
        )}
      </section>

      <aside className={`flex flex-col gap-4 overflow-y-auto bg-neutral-900 p-5 transition-all duration-500 ${expanded ? "w-[32rem]" : "w-80"}`}>
        {playing && (
          <div>
            <p className="text-sm text-pink-400">Ahora canta</p>
            <p className="text-2xl font-bold" style={{ color: playing.color }}>{playing.nickname}</p>
            <p className="line-clamp-2 text-neutral-300">{playing.title}</p>
            {started && (
              <div className="mt-2 flex gap-2">
                <button onClick={() => (paused ? player.current?.playVideo() : player.current?.pauseVideo())}
                  className="rounded bg-neutral-800 px-3 py-1">{paused ? "Reanudar" : "Pausar"}</button>
                <button onClick={() => advance(playing.id, "skipped")} className="rounded bg-neutral-800 px-3 py-1">Saltar</button>
              </div>
            )}
          </div>
        )}

        <div>
          <p className="mb-2 text-sm text-neutral-400">Siguientes</p>
          {queued.length === 0 && <p className="text-neutral-500">La cola está vacía</p>}
          <ol className="flex flex-col gap-2">
            {queued.slice(0, expanded ? 5 : 3).map((q, i) => (
              <li key={q.id} className="flex items-center gap-2 rounded bg-neutral-800 p-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold" style={{ color: q.color }}>{q.nickname}</p>
                  <p className="truncate text-sm text-neutral-300">{q.title}</p>
                </div>
                <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir" className="px-1 disabled:opacity-20">▲</button>
                <button onClick={() => move(i, 1)} disabled={i === queued.length - 1} aria-label="Bajar" className="px-1 disabled:opacity-20">▼</button>
                <button onClick={() => remove(q.id)} aria-label={`Quitar ${q.title}`} className="px-1 text-neutral-400">✕</button>
              </li>
            ))}
          </ol>
          {queued.length > (expanded ? 5 : 3) && <p className="mt-1 text-sm text-neutral-500">y {queued.length - (expanded ? 5 : 3)} más</p>}
        </div>

        <div className="mt-auto flex flex-col items-center gap-2">
          {qr && <img src={qr} alt={`QR para unirse a la sala ${code}`} className={`rounded bg-white ${expanded ? "w-72" : "w-36"}`} />}
          <p className="text-center text-neutral-300">
            Únete en <span className="font-semibold">{joinUrl.replace(/^https?:\/\//, "")}</span>
          </p>
          <p className="font-mono text-3xl tracking-[0.3em]">{code}</p>
        </div>
      </aside>
    </main>
  );
}
