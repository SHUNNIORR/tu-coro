"use client";
import { useParams } from "next/navigation";
import { useState } from "react";
import { api, guestKey, useRoom, useStored, type Guest } from "@/lib/client";

export default function GuestRoom() {
  const code = useParams<{ code: string }>().code.toUpperCase();
  const saved = useStored(guestKey(code));
  const [joined, setGuest] = useState<Guest | null>(null);
  const guest: Guest | null | undefined = joined ?? (saved ? JSON.parse(saved) : saved);

  if (guest === undefined) return null;
  if (!guest) return <Join code={code} onJoin={setGuest} />;
  return <Room code={code} guest={guest} />;
}

function Join({ code, onJoin }: { code: string; onJoin: (g: Guest) => void }) {
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    try {
      const g = await api<Guest>(`/api/rooms/${code}/join`, { body: { nickname } });
      localStorage.setItem(guestKey(code), JSON.stringify(g));
      onJoin(g);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6">
      <p className="text-neutral-400">Sala <span className="font-mono tracking-widest">{code}</span></p>
      <h1 className="text-3xl font-bold">¿Cómo te llamamos?</h1>
      <form onSubmit={join} className="flex flex-col gap-3">
        <input autoFocus required value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={24}
          aria-label="Nickname" className="rounded-lg bg-neutral-800 px-4 py-3 text-lg" placeholder="Tu nickname" />
        <button className="rounded-lg bg-pink-600 px-4 py-3 font-semibold">Entrar a la sala</button>
      </form>
      {error && <p role="alert" className="text-red-400">{error}</p>}
    </main>
  );
}

function Room({ code, guest }: { code: string; guest: Guest }) {
  const { state, error } = useRoom(code);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (error) return <p role="alert" className="p-6 text-red-400">{error}</p>;
  if (!state) return <p className="p-6 text-neutral-400">Cargando…</p>;

  const playing = state.queue.find((q) => q.status === "playing");
  const queued = state.queue.filter((q) => q.status === "queued");
  const myNext = queued.findIndex((q) => q.participant_id === guest.id);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api(`/api/rooms/${code}/songs`, { body: { url }, token: guest.token });
      setUrl("");
    } catch (err) {
      onApiError(err);
    }
    setBusy(false);
  }

  // Token guardado que ya no vale (sala recreada, datos borrados): se olvida y se vuelve a pedir el nickname
  function onApiError(err: unknown) {
    if ((err as { status?: number }).status === 401) {
      localStorage.removeItem(guestKey(code));
      location.reload();
    } else setMsg((err as Error).message);
  }

  const remove = (id: string) =>
    api(`/api/rooms/${code}/songs/${id}`, { method: "DELETE", token: guest.token }).catch(onApiError);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-4">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-sm text-neutral-400">{state.room.name ?? "Sala"} · <span className="font-mono">{code}</span></p>
          <p className="font-semibold">Hola, {guest.nickname}</p>
        </div>
        <button onClick={() => navigator.share?.({ title: "Karaoke", url: location.href })}
          className="rounded-lg bg-neutral-800 px-3 py-2 text-sm">Compartir</button>
      </header>

      <section aria-live="polite" className="rounded-xl bg-neutral-900 p-4">
        <p className="text-sm text-pink-400">Sonando en estos momentos...</p>
        {playing ? (
          <div className="mt-2 flex gap-3">
            {playing.thumbnail && <img src={playing.thumbnail} alt="" className="h-16 w-28 rounded object-cover" />}
            <div className="min-w-0">
              <p className="line-clamp-2 font-semibold">{playing.title}</p>
              <p className="text-sm" style={{ color: playing.color }}>{playing.nickname}</p>
            </div>
          </div>
        ) : (
          <p className="mt-2 text-neutral-400">Nada todavía. ¡Agrega la primera!</p>
        )}
      </section>

      {myNext >= 0 && (
        <p className="rounded-lg bg-pink-950 p-3 text-center">
          {myNext === 0 ? "¡Te toca en la siguiente!" : `Te toca en ${myNext + 1}`}
        </p>
      )}

      <form onSubmit={add} className="flex flex-col gap-2">
        <label htmlFor="url" className="text-sm text-neutral-400">Agregar canción (pega el link de YouTube)</label>
        <div className="flex gap-2">
          <input id="url" type="url" required value={url} onChange={(e) => setUrl(e.target.value)}
            className="min-w-0 flex-1 rounded-lg bg-neutral-800 px-3 py-3" placeholder="https://youtu.be/…" />
          <button disabled={busy} className="rounded-lg bg-pink-600 px-4 font-semibold disabled:opacity-50">Agregar</button>
        </div>
        {msg && <p role="alert" className="text-sm text-red-400">{msg}</p>}
      </form>

      <section>
        <h2 className="mb-2 font-semibold">En cola ({queued.length})</h2>
        <ol className="flex flex-col gap-2">
          {queued.map((q, i) => {
            const mine = q.participant_id === guest.id;
            return (
              <li key={q.id} className={`flex items-center gap-3 rounded-lg p-2 ${mine ? "bg-pink-950/60" : "bg-neutral-900"}`}>
                <span className="w-5 text-right text-neutral-500">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate">{q.title}</p>
                  <p className="text-sm" style={{ color: q.color }}>{q.nickname}</p>
                </div>
                {mine && (
                  <button onClick={() => remove(q.id)} aria-label={`Quitar ${q.title}`}
                    className="rounded px-2 py-1 text-sm text-neutral-400 hover:bg-neutral-800">Quitar</button>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </main>
  );
}
