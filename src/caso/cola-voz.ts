/**
 * Revisión del final de cada voz y empalme de audios (lecciones del piloto de Finflow,
 * 2026-12-19): los audios de Higgsfield/ElevenLabs a veces llegan cortados en la última
 * palabra, y repetir la misma frase no lo arregla. Lo que sí funcionó fue generar solo la
 * última frase y empalmarla en la pausa anterior del audio que ya estaba.
 *
 * Las funciones puras (`colaCortada`, `pausasDe`, `filtroEmpalme`) se prueban sin binarios;
 * las que llaman a ffmpeg (`medirCola`, `pausas`, `empalmar`) solo corren desde el CLI.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

/** Un audio bien terminado baja a silencio: si los últimos 50 ms suenan más que esto, se cortó. */
export const COLA_UMBRAL_DB = -45;
/** Tramo final que se mide y tamaño de cada ventana (s). */
export const COLA_SEGUNDOS = 0.6;
export const COLA_VENTANA = 0.05;
/** Silencio que agrega el empalme entre las dos partes y al final (s). */
export const EMPALME_PAUSA = 0.12;
export const EMPALME_COLA = 0.25;

/** true si la última ventana medida (dB RMS) sigue con voz: el audio termina cortado. */
export function colaCortada(rmsDb: number[]): boolean {
  const ultima = rmsDb[rmsDb.length - 1];
  return ultima !== undefined && Number.isFinite(ultima) && ultima > COLA_UMBRAL_DB;
}

function ffmpeg(args: string[]): string {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...args], { encoding: "utf8" });
  if (r.error) throw new Error(`no se pudo ejecutar ffmpeg: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffmpeg terminó con código ${r.status}: ${r.stderr.trim().split("\n").slice(-2).join(" ")}`);
  return r.stderr;
}

/** dB RMS de cada ventana de COLA_VENTANA s en los últimos COLA_SEGUNDOS s del audio. */
export function medirCola(audio: string): number[] {
  if (!existsSync(audio)) throw new Error(`No existe el audio ${audio}`);
  const salida = ffmpeg([
    "-i", audio,
    "-af", `areverse,atrim=0:${COLA_SEGUNDOS},areverse,aresample=44100,asetnsamples=${Math.round(44100 * COLA_VENTANA)},astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level`,
    "-f", "null", "-",
  ]);
  return [...salida.matchAll(/RMS_level=(-?[\d.]+|-inf|inf)/g)].map((m) => (m[1] === "-inf" ? -Infinity : Number(m[1])));
}

/** Motivo para no registrar el audio (termina con voz en el último cuadro) o null si está bien. */
export function revisarCola(audio: string, medir: (a: string) => number[] = medirCola): string | null {
  const rms = medir(audio);
  if (!colaCortada(rms)) return null;
  const db = rms[rms.length - 1]!.toFixed(0);
  return (
    `el audio termina con voz en los últimos ${Math.round(COLA_VENTANA * 1000)} ms (${db} dB; un final limpio baja de ${COLA_UMBRAL_DB} dB): probablemente viene cortado. ` +
    "Avísale a Felipe antes de volver a gastar. Repetir la frase entera no suele servir: genera solo la última frase, " +
    "busca la pausa con `pausas` y únelas con `empalmar`. Si Felipe lo escuchó y está bien, registra con --aceptar-cola."
  );
}

/** Pausas (inicio, fin en s) de la salida de silencedetect. */
export function pausasDe(stderr: string): { desde: number; hasta: number }[] {
  const out: { desde: number; hasta: number }[] = [];
  let desde: number | undefined;
  for (const m of stderr.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    if (m[1] === "start") desde = Math.max(0, Number(m[2]));
    else if (desde !== undefined) {
      out.push({ desde, hasta: Number(m[2]) });
      desde = undefined;
    }
  }
  return out;
}

/** Pausas de al menos 0,12 s bajo −45 dB: los puntos donde se puede cortar entre frases. */
export function pausas(audio: string): { desde: number; hasta: number }[] {
  if (!existsSync(audio)) throw new Error(`No existe el audio ${audio}`);
  return pausasDe(ffmpeg(["-i", audio, "-af", `silencedetect=n=${COLA_UMBRAL_DB}dB:d=0.12`, "-f", "null", "-"]));
}

/**
 * Filtro de `empalmar`: la parte A hasta `corte` s (con 50 ms de salida), EMPALME_PAUSA s de
 * silencio, la parte B entera (con 20 ms de entrada) y EMPALME_COLA s de silencio al final.
 */
export function filtroEmpalme(corte: number): string {
  if (!Number.isFinite(corte) || corte <= 0.1) throw new Error(`El corte debe ser un segundo mayor que 0,1 (recibí ${corte}).`);
  const c = +corte.toFixed(3);
  return (
    `[0:a]atrim=0:${c},afade=t=out:st=${+(c - 0.05).toFixed(3)}:d=0.05,aresample=44100,aformat=channel_layouts=mono,asetpts=PTS-STARTPTS[a];` +
    `[1:a]aresample=44100,aformat=channel_layouts=mono,afade=t=in:d=0.02,asetpts=PTS-STARTPTS[b];` +
    `aevalsrc=0:d=${EMPALME_PAUSA}:s=44100[s];` +
    `[a][s][b]concat=n=3:v=0:a=1,apad=pad_dur=${EMPALME_COLA}`
  );
}

/** Une A (hasta `corte`) con B en `salida` (mp3). La parte B debe terminar limpia. */
export function empalmar(a: string, corte: number, b: string, salida: string): void {
  for (const x of [a, b]) if (!existsSync(x)) throw new Error(`No existe el audio ${x}`);
  ffmpeg(["-y", "-loglevel", "error", "-i", a, "-i", b, "-filter_complex", filtroEmpalme(corte), "-b:a", "192k", salida]);
}
