// Código de sala en casillas, como la entrada de número en un control de karaoke
export function RoomCode({ code, size = "md" }: { code: string; size?: "md" | "lg" | "xl" }) {
  const cell = { md: "h-9 w-7 text-2xl", lg: "h-12 w-9 text-4xl", xl: "h-14 w-11 text-5xl" }[size];
  return (
    <span aria-label={`Código de sala ${code.split("").join(" ")}`} className="inline-flex gap-1">
      {code.split("").map((ch, i) => (
        <span key={i} aria-hidden className={`${cell} grid place-items-center rounded-sm border border-rule bg-ink font-display text-paper font-extrabold`}>
          {ch}
        </span>
      ))}
    </span>
  );
}
