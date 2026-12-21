import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { htmlShell } from "../render/htmlShell.ts";
import { FORMATS, type CarouselSpec } from "../templates/types.ts";
import { theme } from "../theme.ts";
import { REEL_SAFE_BOTTOM, sourceReserve } from "../templates/layout.ts";
import type { ReelTiming } from "./timing.ts";

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * Alto (px desde abajo) del subtítulo: sobre la zona que tapa la interfaz de
 * Instagram (REEL_SAFE_BOTTOM, 440 px) y sobre la fuente al pie, que queda
 * justo encima de esa zona; el bloque de contenido va centrado más arriba.
 */
export const SUBTITULO_BOTTOM = REEL_SAFE_BOTTOM + 60;
/** Tamaño (px) del subtítulo y palabras / caracteres máximos por trozo (como en el cine: una frase, ≤ 2 líneas). */
export const SUBTITULO_SIZE = 54;
/** Relleno vertical (px) de la píldora. */
export const SUBTITULO_PILDORA_PAD = 10;
/** Alto (px) de la píldora de 2 líneas: 2 × interlineado + relleno vertical (ver `subtitulo`). */
export const SUBTITULO_PILDORA_ALTO = Math.round(SUBTITULO_SIZE * 1.2 * 2) + 2 * SUBTITULO_PILDORA_PAD;
/**
 * Zona del subtítulo medida desde abajo (px de 1920): hasta el techo de la píldora
 * de 2 líneas más un margen; la mezcla de Clip oscurece el video ahí (`clips.ts`),
 * porque en blend lighten la píldora tinta no se ve sobre un video.
 */
export const SUBTITULO_ZONA_ALTO = SUBTITULO_BOTTOM + SUBTITULO_PILDORA_ALTO + 60;
/**
 * Subtítulo «abajo» (episodios de una temporada): la píldora va justo sobre la zona
 * que tapa la interfaz de Instagram (REEL_SAFE_BOTTOM), más abajo que el valor por
 * defecto para tapar menos la pantalla del proyecto. Antes iba a 200 px y quedaba
 * bajo el usuario y el caption de Instagram (revisión de la temporada, 2026-12-20).
 */
export const SUBTITULO_BOTTOM_ABAJO = REEL_SAFE_BOTTOM;
/** Tamaño (px) del subtítulo abajo: más chico, para que tape menos la pantalla del proyecto. */
export const SUBTITULO_SIZE_ABAJO = 44;
/** Zona oscurecida del video con el subtítulo abajo (ver `SUBTITULO_ZONA_ALTO`). */
export const SUBTITULO_ZONA_ALTO_ABAJO = SUBTITULO_BOTTOM_ABAJO + Math.round(SUBTITULO_SIZE_ABAJO * 1.2 * 2) + 2 * SUBTITULO_PILDORA_PAD + 60;
export const SUBTITULO_MAX_PALABRAS = 10;
export const SUBTITULO_MAX_CHARS = 48;

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Parte una narración en trozos de subtítulo como en el cine: una frase por
 * trozo (corta por . ! ? …), y una frase larga en grupos de ≤
 * SUBTITULO_MAX_PALABRAS palabras y ≤ SUBTITULO_MAX_CHARS caracteres, cortando
 * de preferencia en una coma. Nunca devuelve trozos vacíos ni de una palabra
 * suelta si puede pegarla al anterior.
 */
export function trozosSubtitulo(texto: string): string[] {
  const limpio = texto.replace(/\s+/g, " ").trim();
  if (!limpio) return [];
  const frases = limpio.split(/(?<=[.!?…])\s+/).map((f) => f.trim()).filter(Boolean);
  const out: string[] = [];
  for (const f of frases) {
    if (f.split(" ").length <= SUBTITULO_MAX_PALABRAS && f.length <= SUBTITULO_MAX_CHARS) {
      out.push(f);
      continue;
    }
    // Frase larga: primero por comas (si cada parte cabe), si no por palabras.
    const partes = f.split(/(?<=[,;:])\s+/).map((x) => x.trim()).filter(Boolean);
    const cabe = (x: string) => x.split(" ").length <= SUBTITULO_MAX_PALABRAS && x.length <= SUBTITULO_MAX_CHARS;
    let grupo = "";
    const cierraGrupo = () => {
      if (grupo) out.push(grupo);
      grupo = "";
    };
    for (const parte of partes) {
      if (!cabe(parte)) {
        cierraGrupo();
        out.push(...partirParejo(parte.split(" ")));
        continue;
      }
      const junto = grupo ? `${grupo} ${parte}` : parte;
      if (cabe(junto)) grupo = junto;
      else {
        cierraGrupo();
        grupo = parte;
      }
    }
    cierraGrupo();
  }
  // Un trozo de 1 palabra corta al final de una frase se pega al anterior si cabe.
  for (let i = out.length - 1; i > 0; i--) {
    const uno = out[i].split(" ").length === 1 && out[i].length <= 8;
    const cabe = out[i - 1].split(" ").length < SUBTITULO_MAX_PALABRAS && (out[i - 1] + " " + out[i]).length <= SUBTITULO_MAX_CHARS + 6;
    if (uno && cabe) out.splice(i - 1, 2, `${out[i - 1]} ${out[i]}`);
  }
  return out;
}

/**
 * Parte `palabras` en el mínimo de trozos que caben (≤ SUBTITULO_MAX_PALABRAS y
 * ≤ SUBTITULO_MAX_CHARS) y, con ese número, en los más parejos: así no queda una
 * palabra suelta en el último trozo («…aceptaba datos de» / «cualquiera.»).
 * Una palabra más larga que el tope va sola.
 */
export function partirParejo(palabras: string[]): string[] {
  const n = palabras.length;
  if (!n) return [];
  const largo = (i: number, j: number) => palabras.slice(i, j).join(" ").length;
  const valido = (i: number, j: number) => j - i === 1 || (j - i <= SUBTITULO_MAX_PALABRAS && largo(i, j) <= SUBTITULO_MAX_CHARS);
  // mejor[k][j]: con k trozos para las primeras j palabras, el trozo más largo (mínimo posible).
  for (let k = 1; k <= n; k++) {
    const mejor: number[][] = Array.from({ length: k + 1 }, () => Array(n + 1).fill(Infinity));
    const corte: number[][] = Array.from({ length: k + 1 }, () => Array(n + 1).fill(-1));
    mejor[0][0] = 0;
    for (let t = 1; t <= k; t++)
      for (let j = 1; j <= n; j++)
        for (let i = t - 1; i < j; i++) {
          if (mejor[t - 1][i] === Infinity || !valido(i, j)) continue;
          const v = Math.max(mejor[t - 1][i], largo(i, j));
          if (v < mejor[t][j]) {
            mejor[t][j] = v;
            corte[t][j] = i;
          }
        }
    if (mejor[k][n] === Infinity) continue;
    const trozos: string[] = [];
    for (let t = k, j = n; t > 0; t--) {
      const i = corte[t][j];
      trozos.unshift(palabras.slice(i, j).join(" "));
      j = i;
    }
    return trozos;
  }
  return palabras;
}

/** Ventana de un trozo en segundos del reel. */
export interface TrozoTiempo {
  texto: string;
  at: number;
  hasta: number;
}

/** Silencio (s) que el último trozo sigue en pantalla tras terminar la voz. */
export const SUBTITULO_COLA = 0.35;

/**
 * Reparte los trozos sobre la voz: cada uno dura en proporción a sus
 * caracteres (más una pausa por la puntuación que lo cierra), empezando en
 * `start` y terminando en `start + segundos` (+ SUBTITULO_COLA el último).
 * Los trozos son continuos: uno termina cuando empieza el siguiente. `tope`
 * (el fin del reel) acota la cola del último: si la voz termina con el reel, la
 * cola no puede alargar la animación más allá del total.
 */
export function tiemposTrozos(trozos: string[], start: number, segundos: number, tope = Infinity): TrozoTiempo[] {
  if (!trozos.length) return [];
  if (!Number.isFinite(start) || start < 0 || !Number.isFinite(segundos) || segundos <= 0) {
    throw new Error(`Tiempos de subtítulo inválidos (inicio ${start} s, voz ${segundos} s).`);
  }
  const peso = trozos.map((t) => t.length + (/[.!?…]$/.test(t) ? 6 : /[,;:]$/.test(t) ? 3 : 0));
  const total = peso.reduce((a, b) => a + b, 0);
  let t = start;
  return trozos.map((texto, i) => {
    const dur = (segundos * peso[i]) / total;
    const at = +t.toFixed(3);
    t += dur;
    const hasta = +(i === trozos.length - 1 ? Math.min(t + SUBTITULO_COLA, tope) : t).toFixed(3);
    return { texto, at, hasta };
  });
}

/** Voz de una escena, para sincronizar su subtítulo: segundo del reel en que empieza y cuánto dura. */
export interface VozEscena {
  start: number;
  segundos: number;
}

/**
 * Subtítulo de la narración (`props.narracion`) en píldora: texto blanco sobre
 * tinta al 88 % (#111111), sin sombra, centrado abajo (sobre la fuente al pie),
 * ≤ 2 líneas. La píldora se lee igual sobre el papel que sobre el video de Clip; un trozo a la vez al ritmo de la voz (`data-sub-at` / `data-sub-hasta`
 * en segundos del reel; el runtime los enciende y apaga). Sin tiempos de voz
 * (sin narración sintetizada), muestra el texto entero mientras dura la escena.
 */
export function subtitulo(narracion: unknown, source?: unknown, voz?: VozEscena, tope = Infinity, base = SUBTITULO_BOTTOM, size = SUBTITULO_SIZE): string {
  if (typeof narracion !== "string" || !narracion.trim()) return "";
  const bottom = base + sourceReserve(typeof source === "string" ? source : undefined);
  const estilo =
    `position:absolute;left:0;right:0;margin:0 auto;width:fit-content;max-width:960px;box-sizing:border-box;padding:${SUBTITULO_PILDORA_PAD}px 32px;border-radius:44px;` +
    `background:rgba(17,17,17,0.88);` +
    `font-family:${theme.fonts.body},system-ui,sans-serif;font-weight:600;font-size:${size}px;line-height:1.2;color:#FFFFFF;` +
    `text-align:center;text-wrap:balance;letter-spacing:-0.005em;`;
  const trozos = voz ? tiemposTrozos(trozosSubtitulo(narracion), voz.start, voz.segundos, tope) : [{ texto: narracion.replace(/\s+/g, " ").trim(), at: NaN, hasta: NaN }];
  // Los trozos van apilados en el mismo sitio (abajo, anclados al borde inferior): solo uno se ve a la vez.
  const spans = trozos
    .map((t) => {
      const tiempos = Number.isFinite(t.at) ? ` data-sub-at="${t.at}" data-sub-hasta="${t.hasta}"` : "";
      return `<span data-sub-trozo=""${tiempos} style="${estilo}bottom:0;">${escapeHtml(t.texto)}</span>`;
    })
    .join("");
  return `<div data-subtitulo="" style="position:absolute;left:0;right:0;bottom:${bottom}px;height:${Math.round(size * 1.2 * 2)}px;pointer-events:none;">${spans}</div>`;
}

/** Lee un archivo de gsap/dist como texto para inyectarlo inline (render offline). */
async function gsapScript(file: string): Promise<string> {
  const dist = dirname(require.resolve("gsap/dist/gsap.min.js"));
  return readFile(join(dist, file), "utf8");
}

/**
 * Arma la página única del reel: todas las escenas apiladas (una por slide, en
 * formato reel; el subtítulo de la narración solo si la escena trae
 * `subtitulos: true`), la barra de progreso, GSAP + SplitText inline, los tiempos y
 * el runtime que expone `window.__reel`. Los fondos `ai` deben venir ya resueltos.
 */
export async function buildReelPage(spec: CarouselSpec, timing: ReelTiming, opts: { voces?: (VozEscena | undefined)[]; subtitulosAbajo?: boolean } = {}): Promise<string> {
  const { width, height } = FORMATS.reel;
  const scenes = spec.slides
    .map((slide, i) => {
      const props = { ...spec.defaults, ...slide.props, format: "reel" as const };
      const markup = renderToStaticMarkup(createElement(slide.template, props));
      // Subtítulo quemado solo con `subtitulos: true` (por defecto apagado: la voz va igual, sin texto abajo).
      const sub = props.subtitulos === true ? subtitulo(props.narracion, props.source, opts.voces?.[i], timing.total, ...(opts.subtitulosAbajo ? [SUBTITULO_BOTTOM_ABAJO, SUBTITULO_SIZE_ABAJO] : [])) : "";
      return `<div data-scene="${i}" data-plantilla="${slide.template.name}" style="position:absolute;left:0;top:0;width:${width}px;height:${height}px;overflow:hidden;">${markup}${sub}</div>`;
    })
    .join("");
  const [gsap, split, runtime] = await Promise.all([
    gsapScript("gsap.min.js"),
    gsapScript("SplitText.min.js"),
    readFile(join(HERE, "runtime.js"), "utf8"),
  ]);
  // Barra de progreso de marca: 8 px en el borde superior, en tinta (look papel), crece de 0 a 100% durante todo el reel (runtime).
  const progress = `<div data-reel-progress style="position:absolute;left:0;top:0;width:${width}px;height:8px;background:${theme.colors.ink};transform-origin:left center;transform:scaleX(0);z-index:10;"></div>`;
  const body =
    `<div style="position:relative;width:${width}px;height:${height}px;overflow:hidden;background:#000;">${scenes}${progress}</div>` +
    `<script>${gsap}</script><script>${split}</script>` +
    `<script>window.__REEL_TIMING__ = ${JSON.stringify(timing)};</script>` +
    `<script>${runtime}</script>`;
  return htmlShell(body);
}
