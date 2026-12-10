"use client";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api, guestKey, useRoom, useStored, type Guest } from "@/lib/client";
import { COLOR_NAMES, COLORS } from "@/lib/colors";
import { parseYouTubeId } from "@/lib/youtube";
import type { SearchResult } from "@/app/api/rooms/[code]/search/route";
import { RoomClosed } from "@/components/RoomClosed";
import { RoomCode } from "@/components/RoomCode";
import { useToast } from "@/components/Toast";

export default function GuestRoom() {
  const code = useParams<{ code: string }>().code.toUpperCase();
  const saved = useStored(guestKey(code));
  const [joined, setGuest] = useState<Guest | null>(null);
  const guest: Guest | null | undefined = joined ?? (saved ? JSON.parse(saved) : saved);

  if (guest === undefined) return null;
  if (!guest) return <Join code={code} onJoin={setGuest} />;
  return <Room code={code} guest={guest} onEdit={setGuest} />;
}

function Join({ code, onJoin }: { code: string; onJoin: (g: Guest) => void }) {
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const g = await api<Guest>(`/api/rooms/${code}/join`, { body: { nickname } });
      localStorage.setItem(guestKey(code), JSON.stringify(g));
      onJoin(g);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 p-6">
      <div className="flex items-center gap-3 text-dim">Sala <RoomCode code={code} /></div>
      <h1 className="font-display text-6xl leading-[1.05] font-black uppercase">¿Cómo te anunciamos?</h1>
      <form onSubmit={join} className="flex flex-col gap-3">
        <label htmlFor="nickname" className="font-semibold">Tu nombre en el cartel</label>
        <input id="nickname" autoFocus required value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={24}
          className="rounded-sm border border-rule bg-stage px-4 py-3 text-lg placeholder:text-dim" placeholder="Ana, Beto, La Voz…" />
        <button disabled={busy} className="rounded-sm bg-flare px-4 py-4 font-display text-2xl font-extrabold text-ink uppercase hover:brightness-110 active:brightness-90 disabled:opacity-50">
          {busy ? "Entrando…" : "Entrar a la sala"}
        </button>
      </form>
      {error && <p role="alert" className="text-flare">{error}</p>}
    </main>
  );
}

function Room({ code, guest, onEdit }: { code: string; guest: Guest; onEdit: (g: Guest) => void }) {
  const { state, error, closed } = useRoom(code);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [toast, notify] = useToast("inset-x-4 bottom-6 flex justify-center");

  if (closed) return <RoomClosed />;
  if (error && !state) return <p role="alert" className="p-6 text-lg text-flare">{error}</p>;
  if (!state) return <p role="status" className="p-6 text-dim">Cargando la sala…</p>;

  const playing = state.queue.find((q) => q.status === "playing");
  const queued = state.queue.filter((q) => q.status === "queued");
  const myNext = queued.findIndex((q) => q.participant_id === guest.id);
  const max = state.room.settings.maxPerPerson ?? 0;
  const mineCount = queued.filter((q) => q.participant_id === guest.id).length;

  // Un solo campo: si es un link de YouTube se agrega directo, si no se busca
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const id = parseYouTubeId(url);
    try {
      if (id) await add(id);
      else setResults((await api<{ results: SearchResult[] }>(`/api/rooms/${code}/search?q=${encodeURIComponent(url)}`, { token: guest.token })).results);
    } catch (err) {
      onApiError(err);
    }
    setBusy(false);
  }

  async function add(youtubeId: string) {
    await api(`/api/rooms/${code}/songs`, { body: { url: `https://youtu.be/${youtubeId}` }, token: guest.token });
    setUrl("");
    setResults(null);
    notify("Canción agregada a la cola");
  }

  async function pick(r: SearchResult) {
    setBusy(true);
    setMsg(null);
    await add(r.id).catch(onApiError);
    setBusy(false);
  }

  // Token guardado que ya no vale (sala recreada, datos borrados): se olvida y se vuelve a pedir el nickname
  function onApiError(err: unknown) {
    if ((err as { status?: number }).status === 401) {
      localStorage.removeItem(guestKey(code));
      location.reload();
    } else setMsg((err as Error).message);
  }

  const remove = (q: { id: string; title: string }) =>
    api(`/api/rooms/${code}/songs/${q.id}`, { method: "DELETE", token: guest.token }).then(() => notify(`Quitada: ${q.title}`), onApiError);

  async function leave() {
    await api(`/api/rooms/${code}/join`, { method: "DELETE", token: guest.token }).catch(() => {}); // si falla igual se sale de este celular
    localStorage.removeItem(guestKey(code));
    location.href = "/";
  }

  // Sin Web Share (p. ej. Firefox de escritorio) se copia el link
  const share = () =>
    navigator.share
      ? navigator.share({ title: "Tu Coro", url: location.href }).catch(() => {})
      : navigator.clipboard.writeText(location.href).then(() => notify("Link de la sala copiado"), () => notify(location.href));

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-8 p-4 pb-10">
      {error && <p role="alert" className="sticky top-0 z-40 -mx-4 bg-flare p-3 text-center font-semibold text-ink">Sin conexión con la sala, reintentando…</p>}
      <header className="flex items-start justify-between gap-3 border-b border-dashed border-rule pb-4">
        <div className="min-w-0">
          <p className="truncate text-dim">{state.room.name ?? "Sala"}</p>
          <p className="truncate font-display text-3xl font-extrabold uppercase" style={{ color: guest.color }}>Hola, {guest.nickname}</p>
          <button onClick={() => setEditing(!editing)} aria-expanded={editing} className="min-h-11 text-dim underline hover:text-paper">
            {editing ? "Cerrar" : "Cambiar nombre o color"}
          </button>
          <div className="mt-2"><RoomCode code={code} /></div>
        </div>
        <button onClick={share}
          className="min-h-11 shrink-0 rounded-sm border border-rule px-3 py-2 hover:border-paper">Compartir</button>
      </header>

      {editing && <EditMe code={code} guest={guest} onSaved={(g) => (onEdit(g), setEditing(false), notify("Listo, así te anunciamos"))} />}

      <section aria-live="polite">
        <h2 className="text-dim">Sonando en estos momentos...</h2>
        {playing ? (
          <div className="mt-2 flex gap-3">
            {playing.thumbnail && <img src={playing.thumbnail} alt="" width={112} height={64} className="h-16 w-28 shrink-0 rounded-sm object-cover" />}
            <div className="min-w-0">
              <p className={`line-clamp-2 font-display leading-[1.05] font-black [overflow-wrap:anywhere] uppercase ${Array.from(playing.nickname).length > 12 ? "text-3xl" : "text-4xl"}`} style={{ color: playing.color }}>{playing.nickname}</p>
              <p className="mt-1 line-clamp-2">{playing.title}</p>
            </div>
          </div>
        ) : (
          <p className="mt-2 font-display text-3xl font-extrabold uppercase">Escenario libre. Pide la primera.</p>
        )}
      </section>

      {myNext >= 0 && (
        <p className={`rounded-sm border-t-2 border-dashed border-ink bg-flare p-3 text-center font-display text-2xl font-extrabold text-ink uppercase ${myNext === 0 ? "your-turn" : ""}`}>
          {myNext === 0 ? "¡Te toca en la siguiente!" : `Te toca en ${myNext + 1}`}
        </p>
      )}

      <form onSubmit={submit} className="flex flex-col gap-2">
        <label htmlFor="url" className="font-semibold">Pide una canción <span className="font-normal text-dim">(búscala o pega el link de YouTube)</span></label>
        <div className="flex gap-2">
          <input id="url" type="search" required value={url} onChange={(e) => setUrl(e.target.value)} enterKeyHint="search"
            className="min-w-0 flex-1 rounded-sm border border-rule bg-stage px-3 py-3 placeholder:text-dim" placeholder="Artista o canción…" />
          <button disabled={busy} className="rounded-sm bg-flare px-4 font-semibold text-ink hover:brightness-110 active:brightness-90 disabled:opacity-50">
            {busy ? "Un momento…" : parseYouTubeId(url) ? "Agregar" : "Buscar"}
          </button>
        </div>
        {max > 0 && <p className="text-dim">Hasta {max} {max === 1 ? "canción" : "canciones"} en cola por persona. Tienes {mineCount}.</p>}
        {msg && <p role="alert" className="text-flare">{msg}</p>}
      </form>

      {results && (
        <section aria-label="Resultados de búsqueda">
          <h2 className="mb-1 flex items-baseline justify-between border-b border-rule pb-2">
            <span className="font-display text-2xl font-extrabold uppercase">Resultados</span>
            <button onClick={() => setResults(null)} className="min-h-11 px-2 text-dim hover:text-paper">Cerrar</button>
          </h2>
          {results.length === 0 && <p className="py-3 text-dim">No encontramos nada. Prueba con otro nombre.</p>}
          <ul>
            {results.map((r) => (
              <li key={r.id} className="flex items-center gap-3 border-b border-rule py-3">
                {r.thumbnail && <img src={r.thumbnail} alt="" width={96} height={54} className="h-14 w-24 shrink-0 rounded-sm object-cover" />}
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2">{r.title}</p>
                  <p className="truncate text-dim">{r.channel}</p>
                </div>
                <button onClick={() => pick(r)} disabled={busy} aria-label={`Agregar ${r.title}`}
                  className="min-h-11 shrink-0 rounded-sm bg-flare px-3 font-semibold text-ink hover:brightness-110 disabled:opacity-50">Agregar</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-1 flex items-baseline justify-between border-b border-rule pb-2">
          <span className="font-display text-2xl font-extrabold uppercase">En cola</span>
          <span className="text-dim">{queued.length} {queued.length === 1 ? "canción" : "canciones"}</span>
        </h2>
        {queued.length === 0 && <p className="py-3 text-dim">Nadie en espera.</p>}
        <ol>
          {queued.map((q, i) => {
            const mine = q.participant_id === guest.id;
            return (
              <li key={q.id} className={`flex items-center gap-3 border-b border-rule py-3 ${mine ? "bg-stage" : ""}`}>
                <span className="w-8 text-right font-display text-2xl font-extrabold text-dim tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                <div className="min-w-0 flex-1">
                  <p className={`truncate font-display font-bold uppercase ${i === 0 ? "text-3xl" : "text-xl"}`} style={{ color: q.color }}>{q.nickname}{mine && " (tú)"}</p>
                  <p className="truncate">{q.title}</p>
                </div>
                {mine && (
                  <button onClick={() => remove(q)} aria-label={`Quitar ${q.title}`}
                    className="min-h-11 rounded-sm px-3 py-2 text-dim hover:bg-ink hover:text-paper">Quitar</button>
                )}
              </li>
            );
          })}
        </ol>
      </section>
      {/* Confirmación en dos pasos: salir quita sus canciones en espera */}
      {confirmLeave ? (
        <div role="group" aria-label="Confirmar salida" className="flex flex-col gap-2 border border-flare p-4">
          <p>¿Salir de la sala?{mineCount === 1 && " Se quita tu canción de la cola."}{mineCount > 1 && ` Se quitan tus ${mineCount} canciones de la cola.`}</p>
          <div className="flex gap-2">
            <button onClick={leave} className="min-h-11 flex-1 rounded-sm bg-flare px-4 font-semibold text-ink hover:brightness-110">Sí, salir</button>
            <button onClick={() => setConfirmLeave(false)} className="min-h-11 flex-1 rounded-sm border border-rule px-4 hover:border-paper">Cancelar</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setConfirmLeave(true)} className="min-h-11 self-start rounded-sm border border-rule px-4 text-dim hover:border-paper hover:text-paper">
          Salir de la sala
        </button>
      )}
      {toast}
    </main>
  );
}

function EditMe({ code, guest, onSaved }: { code: string; guest: Guest; onSaved: (g: Guest) => void }) {
  const [nickname, setNickname] = useState(guest.nickname);
  const [color, setColor] = useState(guest.color);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ nickname: string }>(`/api/rooms/${code}/join`, { method: "PATCH", body: { nickname, color }, token: guest.token });
      const g = { ...guest, nickname: res.nickname, color };
      localStorage.setItem(guestKey(code), JSON.stringify(g));
      onSaved(g);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3 border border-rule p-4">
      <label htmlFor="new-nickname" className="font-semibold">Tu nombre en el cartel</label>
      <input id="new-nickname" required value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={24}
        className="rounded-sm border border-rule bg-stage px-4 py-3 text-lg" />
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 font-semibold">Tu color</legend>
        {COLORS.map((c, i) => (
          <label key={c} className="cursor-pointer">
            <input type="radio" name="color" value={c} checked={color === c} onChange={() => setColor(c)} className="peer sr-only" />
            <span aria-hidden className="block size-11 rounded-full border-4 border-transparent peer-checked:border-paper peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-paper" style={{ background: c }} />
            <span className="sr-only">{COLOR_NAMES[i]}</span>
          </label>
        ))}
      </fieldset>
      <button disabled={busy} className="rounded-sm bg-flare px-4 py-3 font-display text-xl font-extrabold text-ink uppercase hover:brightness-110 disabled:opacity-50">
        {busy ? "Guardando…" : "Guardar"}
      </button>
      {error && <p role="alert" className="text-flare">{error}</p>}
    </form>
  );
}
