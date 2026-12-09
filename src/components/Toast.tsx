"use client";
import { useCallback, useEffect, useRef, useState } from "react";

// Aviso breve abajo de la pantalla; un aviso nuevo reemplaza al anterior.
export function useToast(className = "") {
  const [toast, setToast] = useState<{ text: string; error: boolean; n: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((text: string, error = false) => {
    clearTimeout(timer.current);
    setToast((t) => ({ text, error, n: (t?.n ?? 0) + 1 }));
    timer.current = setTimeout(() => setToast(null), 2500);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const node = (
    <div role="status" aria-live="polite" className={`pointer-events-none fixed z-50 ${className}`}>
      {toast && (
        <p key={toast.n} className={`toast rounded-sm px-5 py-3 font-semibold shadow-lg ${toast.error ? "bg-flare text-ink" : "bg-paper text-ink"}`}>
          {toast.text}
        </p>
      )}
    </div>
  );
  return [node, show] as const;
}
