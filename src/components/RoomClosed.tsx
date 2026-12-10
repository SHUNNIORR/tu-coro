import Link from "next/link";

// Pantalla final cuando la sala se cierra (el host la termina o pasan 2 h sin actividad), para la TV y para los celulares
export function RoomClosed({ tv = false }: { tv?: boolean }) {
  return (
    <main role="status" className={`mx-auto flex w-full flex-1 flex-col justify-center gap-6 ${tv ? "max-w-5xl p-16" : "max-w-md p-6"}`}>
      <p className={`text-dim ${tv ? "text-3xl" : ""}`}>Gracias por cantar</p>
      <h1 className={`font-display leading-[1.05] font-black uppercase ${tv ? "text-9xl" : "text-7xl"}`}>
        Se acabó
        <br />
        la función
      </h1>
      <p className={tv ? "text-3xl" : "text-lg"}>La sala se cerró (la terminó el host o pasaron 2 horas sin actividad). Ya no se pueden pedir canciones.</p>
      <Link href="/" className={`self-start rounded-sm border border-rule px-4 py-3 hover:border-paper ${tv ? "text-2xl" : ""}`}>
        Crear otra sala
      </Link>
    </main>
  );
}
