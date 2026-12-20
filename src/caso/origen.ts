/**
 * Origen de un episodio generado: `salida/ep-NN/origen.json` dice de qué temporada aprobada
 * salió el reel (hash de temporada.json + guiones) y cuál es el reel (sha256). /publicar lo
 * compara con el estado actual: así no se programa un reel viejo que quedó en salida/ después
 * de cambiar y volver a aprobar la temporada.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { estadoTemporada, hashTemporada } from "./temporada.ts";

export const ORIGEN = "origen.json";
/** Reel de un episodio de /caso: `…/caso/salida/ep-NN/reel.mp4`. */
export const EPISODIO_CASO = /[\/\\]caso[\/\\]salida[\/\\]ep-(\d{2})[\/\\]reel\.mp4$/;

interface Origen {
  episodio: number;
  temporada: string;
  reel_sha256: string;
}

function sha256Archivo(ruta: string): string {
  return createHash("sha256").update(readFileSync(ruta)).digest("hex");
}

/** Borra el origen de un episodio antes de generarlo: si el render falla, el reel viejo queda sin origen válido. */
export function borrarOrigen(dirEpisodio: string): void {
  rmSync(join(dirEpisodio, ORIGEN), { force: true });
}

/** Escribe el origen del reel recién generado, con el hash de la temporada leído ANTES del render. */
export function escribirOrigen(reel: string, n: number, temporada: string): void {
  const origen: Origen = { episodio: n, temporada, reel_sha256: sha256Archivo(reel) };
  writeFileSync(join(dirname(reel), ORIGEN), JSON.stringify(origen, null, 2) + "\n");
}

/**
 * Motivos para no programar `video` como episodio (vacío = está bien). Solo mira los reels
 * `caso/salida/ep-NN/reel.mp4` (por su ruta real, así un enlace simbólico no lo esquiva).
 */
export function problemasOrigenEpisodio(video: string): string[] {
  let real: string;
  try {
    real = realpathSync(video);
  } catch {
    return []; // el video que no existe lo rechaza la revisión del video
  }
  const m = EPISODIO_CASO.exec(real);
  if (!m) return [];
  const dirEp = dirname(real);
  const dirCaso = dirname(dirname(dirEp));
  const n = Number(m[1]);
  const regenerar = `vuelve a correr generar-episodio ${n}`;
  const archivo = join(dirEp, ORIGEN);
  if (!existsSync(archivo)) return [`${basename(dirEp)} no tiene ${ORIGEN} (se generó antes o el render falló): ${regenerar}`];
  let o: Partial<Origen>;
  try {
    o = JSON.parse(readFileSync(archivo, "utf8")) as Partial<Origen>;
  } catch {
    return [`${ORIGEN} de ${basename(dirEp)} no se lee: ${regenerar}`];
  }
  const out: string[] = [];
  if (o.episodio !== n) out.push(`${ORIGEN} es de otro episodio (${String(o.episodio)}): ${regenerar}`);
  if (o.reel_sha256 !== sha256Archivo(real)) out.push(`el reel no es el que generó generar-episodio (cambió después): ${regenerar}`);
  if (estadoTemporada(dirCaso) !== "aprobada") out.push("la temporada no está aprobada tal como está ahora: apruébala y vuelve a generar el episodio");
  else if (o.temporada !== hashTemporada(dirCaso)) out.push(`el reel salió de una versión anterior de la temporada: ${regenerar}`);
  return out;
}
