"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

export type QueueItem = {
  id: string;
  youtube_id: string;
  title: string;
  channel: string | null;
  thumbnail: string | null;
  position: number;
  status: "queued" | "playing";
  participant_id: string;
  nickname: string;
  color: string;
};
export type RoomState = { room: { code: string; name: string | null; settings: { maxPerPerson?: number } }; queue: QueueItem[] };
export type Guest = { id: string; token: string; nickname: string; color?: string };

export const hostKey = (code: string) => `karaoke:host:${code}`;
export const guestKey = (code: string) => `karaoke:guest:${code}`;

// Lee localStorage sin desajuste de hidratación: undefined en el servidor, string | null en el navegador
export function useStored(key: string) {
  return useSyncExternalStore(
    () => () => {},
    () => localStorage.getItem(key),
    () => undefined,
  );
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; token?: string } = {}) {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: {
      "content-type": "application/json",
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error((data as { error?: string }).error ?? `Error ${res.status}`), { status: res.status });
  return data as T;
}

// Estado de la sala: se pide por HTTP y se vuelve a pedir cada vez que el WebSocket avisa un cambio.
export function useRoom(code: string) {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);

  const refresh = useCallback(() => {
    api<RoomState>(`/api/rooms/${code}`).then(
      (s) => (setState(s), setError(null)),
      (e: Error & { status?: number }) => (e.status === 410 ? setClosed(true) : setError(e.message)),
    );
  }, [code]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let ping: ReturnType<typeof setInterval>;
    let retry: ReturnType<typeof setTimeout>;
    let closed = false;
    const connect = () => {
      ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/${code}`);
      ws.onopen = () => {
        refresh();
        ping = setInterval(() => ws?.send("ping"), 30_000);
      };
      ws.onmessage = (e) => e.data !== "pong" && refresh();
      ws.onclose = () => {
        clearInterval(ping);
        if (!closed) retry = setTimeout(connect, 3000);
      };
    };
    refresh();
    connect();
    return () => {
      closed = true;
      clearInterval(ping);
      clearTimeout(retry);
      ws?.close();
    };
  }, [code, refresh]);

  return { state, error, closed, refresh };
}

// Posición fraccionaria para mover el ítem `i` una casilla arriba (-1) o abajo (+1) entre los en cola.
export function movedPosition(queued: QueueItem[], i: number, dir: -1 | 1): number | null {
  const j = i + dir;
  if (j < 0 || j >= queued.length) return null;
  const [a, b] = dir === -1 ? [queued[j - 1], queued[j]] : [queued[j], queued[j + 1]];
  if (a && b) return (a.position + b.position) / 2;
  return dir === -1 ? b.position - 1 : a.position + 1;
}
