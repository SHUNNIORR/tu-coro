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

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-10 p-6">
      <h1 className="text-4xl font-bold">🎤 Karaoke</h1>

      <form onSubmit={createRoom} className="flex flex-col gap-3">
        <label className="text-sm text-neutral-400" htmlFor="name">Nombre de la sala (opcional)</label>
        <input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60}
          className="rounded-lg bg-neutral-800 px-4 py-3" placeholder="Cumple de Ana" />
        <button disabled={busy} className="rounded-lg bg-pink-600 px-4 py-3 font-semibold disabled:opacity-50">
          Crear sala
        </button>
        <p className="text-sm text-neutral-500">Ábrela en la TV o laptop que va a reproducir los videos.</p>
      </form>

      <form onSubmit={(e) => (e.preventDefault(), code.length === 6 && router.push(`/r/${code}`))} className="flex flex-col gap-3">
        <label className="text-sm text-neutral-400" htmlFor="code">¿Ya tienes un código?</label>
        <div className="flex gap-2">
          <input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))}
            maxLength={6} className="flex-1 rounded-lg bg-neutral-800 px-4 py-3 tracking-widest uppercase" placeholder="ABCDEF" />
          <button className="rounded-lg bg-neutral-700 px-4 py-3 font-semibold">Entrar</button>
        </div>
      </form>
      {error && <p role="alert" className="text-red-400">{error}</p>}
    </main>
  );
}
