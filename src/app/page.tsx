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

  const field = "rounded-sm border border-rule bg-stage px-4 py-3 text-lg placeholder:text-dim lg:bg-ink lg:py-4 lg:text-2xl";

  return (
    // Celular: una columna. PC/TV: cartel a la izquierda y talón con las acciones a la derecha, legible a distancia.
    <main className="mx-auto grid w-full max-w-md flex-1 content-center gap-12 p-6 lg:max-w-[96rem] lg:grid-cols-[1.15fr_1fr] lg:items-center lg:gap-20 lg:px-16 lg:py-12">
      <header>
        <p className="mb-6 flex items-center gap-3 font-display text-3xl font-black uppercase lg:mb-10 lg:text-4xl">
          <img src="/logo.svg" alt="" width={44} height={44} className="lg:h-14 lg:w-14" />
          Tu Coro
        </p>
        <p className="text-dim lg:text-2xl">Esta noche canta</p>
        <h1 className="font-display text-8xl leading-[0.9] font-black uppercase lg:text-9xl 2xl:text-[11rem]">
          tu
          <br className="lg:hidden" /> gente
        </h1>
        <p className="mt-4 text-lg lg:mt-6 lg:max-w-xl lg:text-2xl">Una pantalla pone los videos. Cada quien pide su canción desde el celular.</p>

        {/* El flujo con dos aparatos es lo que más confunde: en pantalla grande se explica como un programa de concierto */}
        <ol className="mt-8 hidden max-w-xl lg:block 2xl:mt-12">
          {[
            ["Crea la sala aquí", "en el PC o la TV que va a poner los videos y el sonido."],
            ["Tus amigos escanean el QR", "y piden canciones desde su celular, sin instalar nada."],
            ["Suena en orden de llegada", "y el nombre de quien canta sale en grande."],
          ].map(([title, text], i) => (
            <li key={i} className="flex gap-5 border-t border-rule py-4 text-xl">
              <span className="w-12 shrink-0 font-display text-3xl font-extrabold text-dim tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              <p><span className="font-semibold">{title}</span> {text}</p>
            </li>
          ))}
        </ol>
      </header>

      <div className="flex flex-col gap-10 lg:gap-0 lg:rounded-sm lg:border lg:border-rule lg:bg-stage">
        <form onSubmit={createRoom} className="flex flex-col gap-3 lg:gap-4 lg:p-10">
          <h2 className="hidden font-display text-5xl font-black uppercase lg:block">Armar la noche</h2>
          <label className="font-semibold lg:text-xl" htmlFor="name">Nombre de la sala <span className="font-normal text-dim">(opcional)</span></label>
          <input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className={field} placeholder="Cumple de Ana" />
          <button disabled={busy} className="rounded-sm bg-flare px-4 py-4 font-display text-2xl font-extrabold text-ink uppercase hover:brightness-110 active:brightness-90 disabled:opacity-50 lg:py-5 lg:text-4xl">
            {busy ? "Creando…" : "Crear sala"}
          </button>
          {error && <p role="alert" className="text-flare lg:text-xl">{error}</p>}
          <p className="text-dim lg:text-xl">Se abre la pantalla de la TV con el QR para que entren tus amigos.</p>
        </form>

        {/* Talón: la línea perforada separa al host de quien ya tiene un código */}
        <form onSubmit={(e) => (e.preventDefault(), code.length === 6 && router.push(`/r/${code}`))}
          className="flex flex-col gap-3 border-t border-dashed border-rule pt-8 lg:border-t-2 lg:bg-ink lg:p-10">
          <label className="font-semibold lg:text-xl" htmlFor="code">¿Te pasaron un código?</label>
          <div className="flex gap-2">
            <input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
              maxLength={6} autoComplete="off" className={`${field} min-w-0 flex-1 font-display lg:bg-stage text-2xl font-extrabold tracking-[0.3em] uppercase lg:text-4xl`} placeholder="ABCDEF" />
            <button disabled={code.length !== 6} className="rounded-sm border border-paper px-5 font-semibold enabled:hover:bg-paper enabled:hover:text-ink disabled:opacity-50 lg:px-8 lg:text-xl">Entrar</button>
          </div>
        </form>
      </div>
    </main>
  );
}
