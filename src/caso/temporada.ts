/**
 * Modo temporada de /caso: `temporada.json` con 4 a 6 episodios, cada uno con su
 * borrador en `episodios/ep-NN.json` (mismo formato que borrador.json). Tiene su propia
 * puerta (`motivosTemporada`) y su propia aprobación (`aprobado-temporada.json`, mismo
 * esquema de hash que aprobado.json): si `temporada.json` cambia, la aprobación caduca.
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { z } from "zod";
import { guardarHashAprobado, hashGuardado, hashHistoria } from "./aprobacion.ts";
import { borradorASpec } from "../calendario/draft.ts";
import { textosNarracion } from "../reel/voz.ts";
import { hallazgosSensibles } from "./filtro.ts";
import { leerBorrador, motivosDeBorrador } from "./generar.ts";

export const MOMENTOS = ["problema-y-resultado", "primer-intento", "lo-que-se-rompio", "el-giro", "lo-que-quedo"] as const;

export const EpisodioSchema = z.object({
  n: z.number().int().min(1),
  momento: z.enum(MOMENTOS),
  gancho: z.string(),
  caption: z.string(),
  borrador: z.string().regex(/^ep-\d{2}\.json$/),
});

export const TemporadaSchema = z.object({
  serie: z.string().min(1).max(40),
  episodios: z.array(EpisodioSchema),
});

export type Episodio = z.infer<typeof EpisodioSchema>;
export type Temporada = z.infer<typeof TemporadaSchema>;

const ARCHIVO = "temporada.json";
const APROBADO = "aprobado-temporada.json";
const AVISO_VOZ = "voz generada con IA";

/** Fechas y días de la semana: el video nunca los lleva (la fecha va solo en el caption). */
/** El cierre de la serie reemplaza «PARTIR» en toda la cuenta: ningún texto de un episodio lo pide. */
const PARTIR = /\bPARTIR\b/;

const FECHA = /\b(lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\b|\b\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b|\b\d{4}-\d{2}-\d{2}\b/i;

/** `reason` exacto del Cta que cierra el episodio `n` de `total`. */
export function cierreEpisodio(n: number, total: number): string {
  return n < total ? `Sigue la serie: episodio ${n + 1}` : "Sigue la serie: próxima temporada";
}

function textos(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(textos);
  if (v && typeof v === "object") return Object.values(v).flatMap(textos);
  return [];
}

/** Ruta real de `episodios/<nombre>` si existe y no sale de episodios/ (ni por enlace simbólico). */
export function borradorDentro(dirCaso: string, nombre: string): string | null {
  const base = resolve(dirCaso, "episodios");
  const abs = resolve(base, nombre);
  if (!abs.startsWith(base + sep) || !existsSync(abs)) return null;
  try {
    const real = realpathSync(abs);
    return real.startsWith(realpathSync(base) + sep) ? real : null;
  } catch {
    return null;
  }
}

/**
 * Motivos para no aprobar ni generar la temporada (vacío = está bien): forma, 4 a 6
 * episodios, `n` de 1 a N, arco en el orden de MOMENTOS, aviso de voz en cada caption,
 * y por episodio: su borrador existe, pasa `motivosDeBorrador`, cierra con el Cta que
 * le toca, tiene al menos una escena narrada, no tiene fechas ni días en el video y no
 * dice «PARTIR» (ni en el video ni en su gancho o caption).
 */
export function motivosTemporada(dirCaso: string, texto: string): string[] {
  let crudo: unknown;
  try {
    crudo = JSON.parse(texto.replace(/^﻿/, ""));
  } catch (e) {
    return [`${ARCHIVO} no es JSON válido: ${e instanceof Error ? e.message : e}`];
  }
  const r = TemporadaSchema.safeParse(crudo);
  if (!r.success) {
    return r.error.issues.map((i) => `${ARCHIVO} no es válido: ${i.path.join(".") || "(raíz)"}: ${i.message}`);
  }
  const t = r.data;
  const motivos: string[] = [];
  const total = t.episodios.length;

  // Ganchos y captions también son públicos: sin datos sensibles ni «Felipe».
  const publicos = [t.serie, ...t.episodios.flatMap((e) => [e.gancho, e.caption])];
  const hallazgos = publicos.flatMap((x) => hallazgosSensibles(x));
  if (hallazgos.length) {
    const cuenta = new Map<string, number>();
    for (const h of hallazgos) cuenta.set(h.tipo, (cuenta.get(h.tipo) ?? 0) + 1);
    motivos.push(`${ARCHIVO} contiene datos sensibles (${[...cuenta].map(([k, n]) => `${k}: ${n}`).join(", ")}).`);
  }
  if (publicos.some((x) => /felipe/i.test(x))) motivos.push(`${ARCHIVO} menciona «Felipe»: la serie firma como la cuenta, nunca con su nombre.`);

  if (total < 4 || total > 6) motivos.push(`La temporada debe tener de 4 a 6 episodios (tiene ${total}).`);

  t.episodios.forEach((e, i) => {
    if (e.n !== i + 1) motivos.push(`El episodio en la posición ${i + 1} tiene n ${e.n}: n debe ir de 1 a ${total}, consecutivo.`);
  });

  // Arco: índices de MOMENTOS sin retroceder; el primero y el último, una sola vez y en su lugar.
  const idx = t.episodios.map((e) => MOMENTOS.indexOf(e.momento));
  if (total) {
    const primero = MOMENTOS[0];
    const ultimo = MOMENTOS[MOMENTOS.length - 1];
    if (idx[0] !== 0) motivos.push(`El primer episodio debe ser ${primero}.`);
    if (idx[total - 1] !== MOMENTOS.length - 1) motivos.push(`El último episodio debe ser ${ultimo}.`);
    if (idx.filter((x) => x === 0).length > 1) motivos.push(`${primero} va una sola vez, en el primer episodio.`);
    if (idx.filter((x) => x === MOMENTOS.length - 1).length > 1) motivos.push(`${ultimo} va una sola vez, en el último episodio.`);
    if (idx.some((x, i) => i > 0 && x < idx[i - 1]!)) motivos.push(`Los momentos deben seguir el orden ${MOMENTOS.join(" → ")}.`);
  }

  for (const e of t.episodios) {
    if ([e.gancho, e.caption].some((x) => PARTIR.test(x))) {
      motivos.push(`El episodio ${e.n} dice «PARTIR» en su gancho o caption: la serie cierra con «Sigue la serie», no con PARTIR.`);
    }
    if (!e.caption.includes(AVISO_VOZ)) motivos.push(`El caption del episodio ${e.n} debe decir «${AVISO_VOZ}».`);
  }

  const vistos = new Set<string>();
  for (const e of t.episodios) {
    if (vistos.has(e.borrador)) motivos.push(`${e.borrador} se usa en más de un episodio.`);
    vistos.add(e.borrador);
    const ruta = borradorDentro(dirCaso, e.borrador);
    if (!ruta) {
      motivos.push(`Falta episodios/${e.borrador} (episodio ${e.n}) dentro de la carpeta del caso.`);
      continue;
    }
    const contenido = readFileSync(ruta, "utf8");
    const propios = motivosDeBorrador(dirCaso, contenido, e.borrador);
    motivos.push(...propios.map((m) => (m.includes(e.borrador) ? m : `${e.borrador}: ${m}`)));
    let b: unknown;
    try {
      b = JSON.parse(contenido.replace(/^﻿/, ""));
    } catch {
      continue; // motivosDeBorrador ya lo dijo
    }
    const textoVideo = textos(b);
    const conFecha = textoVideo.find((x) => FECHA.test(x));
    if (conFecha !== undefined) {
      motivos.push(`${e.borrador}: el video no lleva fecha ni día de la semana («${conFecha.slice(0, 60)}»); la fecha va solo en el caption.`);
    }
    if (textoVideo.some((x) => PARTIR.test(x))) {
      motivos.push(`${e.borrador}: el video dice «PARTIR»; la serie cierra con «Sigue la serie», no con PARTIR.`);
    }
    // Sin una escena narrada saldría un reel mudo (la voz clonada es el episodio).
    let narradas: number | null = null;
    try {
      const { borrador } = leerBorrador(dirCaso, b);
      narradas = textosNarracion(borradorASpec(borrador, { format: "reel" })).filter((x) => x !== undefined).length;
    } catch {
      // Borrador inválido: motivosDeBorrador ya lo dijo.
    }
    if (narradas === 0) motivos.push(`${e.borrador}: ninguna escena tiene narración; el episodio va narrado con la voz clonada.`);
    const cierre = cierreEpisodio(e.n, total);
    const slides = (b as { slides?: unknown } | null)?.slides;
    const tieneCierre = Array.isArray(slides) && slides.some((s) => {
      const sl = s as { template?: unknown; props?: { reason?: unknown } } | null;
      return sl?.template === "Cta" && sl.props?.reason === cierre;
    });
    if (!tieneCierre) motivos.push(`${e.borrador}: debe cerrar con una escena Cta con reason «${cierre}».`);
  }
  return motivos;
}

/**
 * Hash de lo que se aprueba: `temporada.json` más el contenido de cada `episodios/<borrador>`
 * en el orden de los episodios, cada parte con su nombre de archivo y un separador (así,
 * mover contenido entre archivos también cambia el hash). null si temporada.json no se lee,
 * no trae la lista de episodios o algún borrador falta, sale de episodios/ o no se lee.
 */
function hashTemporada(dirCaso: string): string | null {
  let texto: string;
  try {
    texto = readFileSync(join(dirCaso, ARCHIVO), "utf8");
  } catch {
    return null;
  }
  let episodios: unknown;
  try {
    episodios = (JSON.parse(texto.replace(/^\uFEFF/, "")) as { episodios?: unknown } | null)?.episodios;
  } catch {
    return null;
  }
  if (!Array.isArray(episodios)) return null;
  const partes = [`${ARCHIVO}\n${texto}`];
  for (const e of episodios) {
    const nombre = (e as { borrador?: unknown } | null)?.borrador;
    if (typeof nombre !== "string" || !/^ep-\d{2}\.json$/.test(nombre)) return null;
    const ruta = borradorDentro(dirCaso, nombre);
    if (!ruta) return null;
    try {
      partes.push(`episodios/${nombre}\n${readFileSync(ruta, "utf8")}`);
    } catch {
      return null;
    }
  }
  return hashHistoria(partes.join("\n\u0000\n"));
}

/**
 * Aprueba la temporada actual (temporada.json y los guiones de todos sus episodios): guarda
 * su hash en aprobado-temporada.json. Rechaza si tiene motivos o si algún guion no se lee.
 */
export function aprobarTemporada(dirCaso: string): void {
  const archivo = join(dirCaso, ARCHIVO);
  if (!existsSync(archivo)) throw new Error(`No hay ${ARCHIVO} en ${dirCaso}`);
  const texto = readFileSync(archivo, "utf8");
  const motivos = motivosTemporada(dirCaso, texto);
  if (motivos.length) throw new Error(`La temporada no se puede aprobar:\n${motivos.map((m) => `- ${m}`).join("\n")}`);
  const hash = hashTemporada(dirCaso);
  if (hash === null) throw new Error(`La temporada no se puede aprobar: no pude leer ${ARCHIVO} o los guiones de episodios/.`);
  guardarHashAprobado(dirCaso, APROBADO, hash);
}

/**
 * "aprobada" si el hash guardado calza con temporada.json y sus guiones; "cambio" si algo
 * se editó (o falta un guion) después de aprobar; "sin-aprobar" si no hay aprobación válida.
 */
export function estadoTemporada(dirCaso: string): "aprobada" | "sin-aprobar" | "cambio" {
  const guardado = hashGuardado(dirCaso, APROBADO);
  if (guardado === null || !existsSync(join(dirCaso, ARCHIVO))) return "sin-aprobar";
  return guardado === hashTemporada(dirCaso) ? "aprobada" : "cambio";
}
