// Una sala sin cambios (canciones, turnos, ajustes) por este tiempo se cierra sola
export const IDLE_MS = 2 * 60 * 60 * 1000;
// Canciones más largas se rechazan al pedirlas (que nadie meta un concierto entero)
export const MAX_VIDEO_SECONDS = 10 * 60;
