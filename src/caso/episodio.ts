/**
 * Episodios de una temporada con la voz clonada. La voz se genera fuera del código
 * (Higgsfield, desde el skill /caso) y se deja un mp3 por escena narrada en
 * `caso/voz/ep-NN-sKK.mp3`, con un `ep-NN-sKK.json` al lado que guarda el texto que dice
 * (`{ "texto": <narración limpia> }`). Si la narración del guion cambia, el audio queda
 * desactualizado y la puerta pide regenerarlo. Sin respaldo con Kokoro: si falta un audio,
 * el episodio no se genera. Pedir y registrar voz exige la temporada aprobada (es lo que
 * autoriza el gasto en Higgsfield), y registrar exige el hash del texto con que se generó el
 * audio (`voz-pendiente` lo da): si el guion cambió entre medio, se rechaza.
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { borradorASpec } from "../calendario/draft.ts";
import { textosNarracion } from "../reel/voz.ts";
import { leerBorrador, motivosHistoria, renderReelCaso, sinImagenesIA } from "./generar.ts";
import { borradorDentro, estadoTemporada, hashTemporada, motivosTemporada, TemporadaSchema } from "./temporada.ts";
import { borrarOrigen, escribirOrigen } from "./origen.ts";

const dos = (x: number): string => String(x).padStart(2, "0");

function validarNumero(x: number, que: string): void {
  if (!Number.isInteger(x) || x < 1 || x > 99) throw new Error(`${que} debe ser un entero de 1 a 99 (recibí ${x}).`);
}

/** Audio de la escena `escena` (1-based) del episodio `n`, relativo a la carpeta del caso. */
export function rutaVoz(n: number, escena: number): string {
  validarNumero(n, "El episodio");
  validarNumero(escena, "La escena");
  return `voz/ep-${dos(n)}-s${dos(escena)}.mp3`;
}

const rutaTexto = (n: number, escena: number): string => rutaVoz(n, escena).replace(/\.mp3$/, ".json");

/** Ruta real de `episodios/<borrador>` del episodio `n` según temporada.json. Lanza si no está. */
function archivoEpisodio(dirCaso: string, n: number): string {
  let crudo: unknown;
  try {
    crudo = JSON.parse(readFileSync(join(dirCaso, "temporada.json"), "utf8").replace(/^﻿/, ""));
  } catch {
    throw new Error("No hay temporada.json válido en la carpeta del caso.");
  }
  const t = TemporadaSchema.safeParse(crudo);
  if (!t.success) throw new Error("temporada.json no es válido: corre aprobar-temporada para ver los motivos.");
  const ep = t.data.episodios.find((e) => e.n === n);
  if (!ep) throw new Error(`La temporada no tiene el episodio ${n}.`);
  const ruta = borradorDentro(dirCaso, ep.borrador);
  if (!ruta) throw new Error(`Falta episodios/${ep.borrador} (episodio ${n}) dentro de la carpeta del caso.`);
  return ruta;
}

/** Narración limpia de cada escena del guion (`undefined` donde no hay): la misma que se narra en el reel. */
function narracionesDe(dirCaso: string, texto: string): (string | undefined)[] {
  const { borrador } = leerBorrador(dirCaso, JSON.parse(texto.replace(/^﻿/, "")));
  return textosNarracion(borradorASpec(borrador, { format: "reel" }));
}

/**
 * Ruta real de `rel` (dentro de voz/) si existe y no sale de `<dirCaso>/voz/`, ni por un
 * enlace simbólico de `voz` ni del archivo; si no, null.
 */
function vozDentro(dirCaso: string, rel: string): string | null {
  const base = resolve(dirCaso, "voz");
  const abs = resolve(dirCaso, rel);
  if (!abs.startsWith(base + sep) || !existsSync(abs)) return null;
  try {
    const baseReal = realpathSync(base);
    if (baseReal !== join(realpathSync(dirCaso), "voz")) return null;
    const real = realpathSync(abs);
    return real.startsWith(baseReal + sep) ? real : null;
  } catch {
    return null;
  }
}

/** Texto guardado junto al audio (null si no hay .json válido). */
function textoGuardado(dirCaso: string, n: number, escena: number): string | null {
  const ruta = vozDentro(dirCaso, rutaTexto(n, escena));
  if (!ruta) return null;
  try {
    const t = (JSON.parse(readFileSync(ruta, "utf8")) as { texto?: unknown } | null)?.texto;
    return typeof t === "string" ? t : null;
  } catch {
    return null;
  }
}

/** Hash corto (12 hex) de una narración limpia: liga el audio generado al texto que dice. */
export function hashNarracion(texto: string): string {
  return createHash("sha256").update(texto, "utf8").digest("hex").slice(0, 12);
}

export interface VozPendiente {
  escena: number;
  texto: string;
  /** `hashNarracion(texto)`: se pasa tal cual a `registrarVoz` / `voz`. */
  hash: string;
  archivo: string;
}

/** Lanza si la temporada no está aprobada tal como está ahora (puerta del gasto en voz). */
function exigirTemporadaAprobada(dirCaso: string): void {
  const estado = estadoTemporada(dirCaso);
  if (estado === "aprobada") return;
  throw new Error(
    estado === "cambio"
      ? "La temporada cambió después de aprobarla (temporada.json o un guion): revísala y corre aprobar-temporada antes de generar voz."
      : "La temporada no está aprobada: corre aprobar-temporada antes de generar voz.",
  );
}

/** Pendientes del episodio `n` sobre el guion `texto` ya leído. */
function pendientesDe(dirCaso: string, n: number, texto: string): VozPendiente[] {
  return narracionesDe(dirCaso, texto).flatMap((t, i) => {
    if (t === undefined) return [];
    const escena = i + 1;
    const alDia = vozDentro(dirCaso, rutaVoz(n, escena)) !== null && textoGuardado(dirCaso, n, escena) === t;
    return alDia ? [] : [{ escena, texto: t, hash: hashNarracion(t), archivo: join(resolve(dirCaso), rutaVoz(n, escena)) }];
  });
}

/**
 * Escenas narradas del episodio `n` sin audio o con audio desactualizado (el `.json` junto al
 * mp3 no trae exactamente la narración limpia actual). `archivo` es la ruta absoluta donde va
 * el mp3; `escena` es 1-based; `hash` liga el audio a `texto` al registrarlo. Lanza si la
 * temporada no está aprobada, si el episodio no existe o si su guion no se puede leer.
 */
export function vozPendiente(dirCaso: string, n: number): VozPendiente[] {
  validarNumero(n, "El episodio");
  exigirTemporadaAprobada(dirCaso);
  return pendientesDe(dirCaso, n, readFileSync(archivoEpisodio(dirCaso, n), "utf8"));
}

/**
 * Copia `mp3` a `rutaVoz(n, escena)` y escribe al lado su `.json` con la narración actual de
 * la escena. `hash` es el que dio `vozPendiente` para el texto con que se generó el audio:
 * si no calza con la narración actual (el guion cambió), rechaza. Rechaza también si la
 * temporada no está aprobada, si la escena no tiene narración, si `voz` (o el archivo de
 * destino) es un enlace simbólico que sale de la carpeta del caso, o si el destino queda
 * fuera de `voz/`.
 */
export function registrarVoz(dirCaso: string, n: number, escena: number, hash: string, mp3: string): void {
  const relMp3 = rutaVoz(n, escena);
  exigirTemporadaAprobada(dirCaso);
  const textos = narracionesDe(dirCaso, readFileSync(archivoEpisodio(dirCaso, n), "utf8"));
  const texto = textos[escena - 1];
  if (texto === undefined) throw new Error(`La escena ${escena} del episodio ${n} no tiene narración (tiene ${textos.length} escenas).`);
  if (hash.trim().toLowerCase() !== hashNarracion(texto)) {
    throw new Error(
      `El audio no es del texto actual de la escena ${escena} del episodio ${n} (hash ${hash}, el guion pide ${hashNarracion(texto)}): ` +
        "corre voz-pendiente y genera el audio con el texto que da.",
    );
  }
  const origen = resolve(mp3);
  if (!existsSync(origen)) throw new Error(`No existe el audio ${origen}`);

  const base = join(resolve(dirCaso), "voz");
  if (!existsSync(base)) mkdirSync(base);
  if (lstatSync(base).isSymbolicLink() || realpathSync(base) !== join(realpathSync(dirCaso), "voz")) {
    throw new Error("La carpeta voz/ del caso es un enlace simbólico o sale de la carpeta del caso: no escribo ahí.");
  }
  for (const rel of [relMp3, rutaTexto(n, escena)]) {
    const destino = join(resolve(dirCaso), rel);
    if (!destino.startsWith(base + sep)) throw new Error(`${rel} queda fuera de voz/.`);
    let enlace = false;
    try {
      enlace = lstatSync(destino).isSymbolicLink();
    } catch {
      // No existe: se crea.
    }
    if (enlace) throw new Error(`${rel} es un enlace simbólico: bórralo y vuelve a registrar el audio.`);
  }
  copyFileSync(origen, join(resolve(dirCaso), relMp3));
  writeFileSync(join(resolve(dirCaso), rutaTexto(n, escena)), JSON.stringify({ texto }, null, 2) + "\n");
}

/**
 * Motivos para no generar el episodio `n` (vacío = se puede): historia aprobada, temporada
 * aprobada (con sus guiones) y sin motivos, y todos los audios de voz al día.
 */
export function puertaEpisodio(dirCaso: string, n: number): string[] {
  const historia = existsSync(join(dirCaso, "historia.md")) ? readFileSync(join(dirCaso, "historia.md"), "utf8") : null;
  const motivos = motivosHistoria(dirCaso, historia);
  const estado = estadoTemporada(dirCaso);
  if (estado === "sin-aprobar") motivos.push("La temporada no está aprobada: revisa temporada.json y corre aprobar-temporada.");
  else if (estado === "cambio") motivos.push("La temporada cambió después de aprobarla (temporada.json o un guion): revísala y apruébala de nuevo.");
  const archivo = join(dirCaso, "temporada.json");
  if (existsSync(archivo)) motivos.push(...motivosTemporada(dirCaso, readFileSync(archivo, "utf8")));
  try {
    const guion = readFileSync(archivoEpisodio(dirCaso, n), "utf8");
    if ((JSON.parse(guion.replace(/^﻿/, "")) as { audio?: unknown } | null)?.audio === "clips") {
      motivos.push(`El episodio ${n} usa audio "clips": ese sonido reemplaza el del reel y taparía la voz.`);
    }
    const pendientes = pendientesDe(dirCaso, n, guion);
    if (pendientes.length) motivos.push(`faltan ${pendientes.length} audios de voz: corre voz-pendiente (escenas ${pendientes.map((p) => p.escena).join(", ")}).`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!motivos.includes(msg)) motivos.push(msg);
  }
  return motivos;
}

/**
 * Genera el reel del episodio `n` en `salida/ep-NN/reel.mp4` con los audios de `voz/` (nunca
 * Kokoro) y la mezcla de clips/música de `generarCaso`, con subtítulos quemados siempre (se ve
 * sin audio) y sin el Cta que agrega `validateDraft` (termina en el Clip del loop). Sin
 * carrusel ni PDF. Lanza con todos
 * los motivos de la puerta sin escribir nada. El puntaje y la revisión visual van a `avisos`.
 */
export async function generarEpisodio(dirCaso: string, n: number): Promise<{ reel: string; avisos: string[] }> {
  validarNumero(n, "El episodio");
  const motivos = puertaEpisodio(dirCaso, n);
  if (motivos.length) throw new Error(`No se puede generar el episodio ${n}:\n${motivos.map((m) => `- ${m}`).join("\n")}`);

  // El hash de la temporada se lee antes que el guion: si algo cambia durante el render, el
  // origen queda con el hash viejo y /publicar lo rechaza.
  const temporada = hashTemporada(dirCaso);
  if (temporada === null) throw new Error("No pude leer temporada.json o sus guiones.");
  borrarOrigen(join(resolve(dirCaso), "salida", `ep-${dos(n)}`));
  // Una sola lectura del guion: los audios se vuelven a comprobar contra exactamente este texto.
  const texto = readFileSync(archivoEpisodio(dirCaso, n), "utf8");
  if (pendientesDe(dirCaso, n, texto).length) throw new Error(`El guion del episodio ${n} cambió mientras se generaba: corre voz-pendiente.`);
  const leido = leerBorrador(dirCaso, JSON.parse(texto.replace(/^﻿/, "")));
  // Ritmo rápido por defecto en los episodios (piloto 2026-12-19); un guion puede pedir otro.
  const borrador = { ...leido.borrador, pace: leido.borrador.pace ?? ("rapido" as const) };
  const imagenes = leido.imagenes;
  const vocesArchivo = narracionesDe(dirCaso, texto).map((t, i) => {
    if (t === undefined) return undefined;
    const ruta = vozDentro(dirCaso, rutaVoz(n, i + 1));
    if (!ruta) throw new Error(`El audio ${rutaVoz(n, i + 1)} ya no está dentro de voz/.`);
    return ruta;
  });

  const avisos: string[] = [];
  const reel = await sinImagenesIA(() => renderReelCaso(dirCaso, borrador, imagenes, avisos, { nombre: `ep-${dos(n)}`, vocesArchivo, subtitulos: true, subtitulosAbajo: true, sinCta: true }));
  escribirOrigen(reel, n, temporada);
  return { reel, avisos };
}
