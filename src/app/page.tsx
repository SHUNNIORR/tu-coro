"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, hostKey } from "@/lib/client";

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function createRoom(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ code: string; hostToken: string }>("/api/rooms", { body: { name } });
      localStorage.setItem(hostKey(r.code), r.hostToken);
      router.push(`/r/${r.code}/tv`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const field = "rounded-sm border border-rule bg-stage px-4 py-3 text-lg placeholder:text-dim";

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-12 p-6">
      <header>
        <p className="mb-6 flex items-center gap-3 font-display text-3xl font-black uppercase">
          <img src="/logo.svg" alt="" width={44} height={44} />
          Tu Coro
        </p>
        <p className="text-dim">Esta noche canta</p>
        <h1 className="font-display text-8xl leading-[0.85] font-black uppercase">
          tu
          <br />
          gente
        </h1>
        <p className="mt-4 text-lg">Una pantalla pone los videos. Cada quien pide su canción desde el celular.</p>
      </header>

      <form onSubmit={createRoom} className="flex flex-col gap-3">
        <label className="font-semibold" htmlFor="name">Nombre de la sala <span className="font-normal text-dim">(opcional)</span></label>
        <input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={field} placeholder="Cumple de Ana" />
        <button disabled={busy} className="rounded-sm bg-flare px-4 py-4 font-display text-2xl font-extrabold text-ink uppercase hover:brightness-110 active:brightness-90 disabled:opacity-50">
          {busy ? "Creando…" : "Crear sala"}
        </button>
        {error && <p role="alert" className="text-flare">{error}</p>}
        <p className="text-dim">Créala en la TV o laptop que va a reproducir los videos.</p>
      </form>

      <form onSubmit={(e) => (e.preventDefault(), code.length === 6 && router.push(`/r/${code}`))}
        className="flex flex-col gap-3 border-t border-dashed border-rule pt-8">
        <label className="font-semibold" htmlFor="code">¿Te pasaron un código?</label>
        <div className="flex gap-2">
          <input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
            maxLength={6} autoComplete="off" className={`${field} min-w-0 flex-1 font-display text-2xl font-extrabold tracking-[0.3em] uppercase`} placeholder="ABCDEF" />
          <button disabled={code.length !== 6} className="rounded-sm border border-paper px-5 font-semibold enabled:hover:bg-paper enabled:hover:text-ink disabled:opacity-50">Entrar</button>
        </div>
      </form>
    </main>
  );
}
