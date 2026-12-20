// Grabador de pantalla para episodios de /caso: graba una app web local (con datos
// ficticios) dentro de un celular centrado en un cuadro negro de 1080×1920. El negro
// desaparece en el reel (la escena Clip mezcla el video con blend lighten), y el celular
// queda bajo el titular, en el lugar que el piloto de Finflow dejó probado (2026-12-19).
//
// Uso desde el script del proyecto (`<proyecto>/caso/grabar.mjs`, fuera de git):
//
//   import { abrirTelefono } from "/ruta/a/Carrusel/scripts/caso/telefono.mjs";
//   const t = await abrirTelefono({ base: "http://localhost:5199", salida: "/tmp/tomas",
//     login: async (p) => { … }, preparar: () => localStorage.setItem("tema", "oscuro") });
//   await t.grabar("lista", "/actividad", async ({ pausa, scroll }) => { await pausa(2000); await scroll(700); });
//   await t.cerrar();
//
// Después se recorta cada toma con `npm run caso -- clip <proyecto> <toma.webm> <desde> <hasta> <nombre>`.
// Solo para apps corriendo en local con datos ficticios: nunca con la cuenta real.
import { chromium } from "playwright";
import { mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";

export const CUADRO = { ancho: 1080, alto: 1920 };
/** Pantalla del celular (px CSS) y escala dentro del cuadro. */
export const PANTALLA = { ancho: 390, alto: 844, escala: 1.42 };
/** Borde superior del celular: bajo el titular del Clip (tercio superior). */
export const TOPE = 660;
const BISEL = 16;
const RADIO = 72;

const SW = Math.round(PANTALLA.ancho * PANTALLA.escala);
const SH = Math.round(PANTALLA.alto * PANTALLA.escala);
const IZQ = Math.round((CUADRO.ancho - SW) / 2) - BISEL;

/** HTML del marco: el celular con la app en un iframe del mismo origen (conserva la sesión). */
export function marco(ruta) {
  return `<!doctype html><html><body style="margin:0;background:#000;width:${CUADRO.ancho}px;height:${CUADRO.alto}px;overflow:hidden">
<div style="position:absolute;left:${IZQ}px;top:${TOPE}px;width:${SW + 2 * BISEL}px;height:${SH + 2 * BISEL}px;border-radius:${RADIO + BISEL}px;background:#2a2a30;box-shadow:0 0 0 3px #4a4a55 inset"></div>
<div style="position:absolute;left:${IZQ + BISEL}px;top:${TOPE + BISEL}px;width:${SW}px;height:${SH}px;border-radius:${RADIO}px;overflow:hidden;background:#000">
<iframe id="app" src="${ruta}" style="border:0;width:${PANTALLA.ancho}px;height:${PANTALLA.alto}px;transform:scale(${PANTALLA.escala});transform-origin:0 0"></iframe></div>
</body></html>`;
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Abre el navegador, inicia sesión una vez (`login(page)` con la ventana del celular) y
 * devuelve `grabar(nombre, ruta, acciones)`, que deja `<salida>/<nombre>.webm`.
 * `preparar` corre en cada página antes de la app (por ejemplo, fijar el tema oscuro).
 */
export async function abrirTelefono({ base, salida, login, preparar }) {
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) {
    throw new Error(`El grabador solo graba apps en local (recibí ${base}): los episodios usan datos ficticios.`);
  }
  mkdirSync(salida, { recursive: true });
  const navegador = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  let estado;
  if (login) {
    const ctx = await navegador.newContext({ viewport: { width: PANTALLA.ancho, height: PANTALLA.alto } });
    const p = await ctx.newPage();
    await login(p, base);
    estado = await ctx.storageState();
    await ctx.close();
  }

  async function grabar(nombre, ruta, acciones) {
    const ctx = await navegador.newContext({
      viewport: { width: CUADRO.ancho, height: CUADRO.alto },
      deviceScaleFactor: 1,
      ...(estado ? { storageState: estado } : {}),
      recordVideo: { dir: salida, size: { width: CUADRO.ancho, height: CUADRO.alto } },
    });
    if (preparar) await ctx.addInitScript(preparar);
    const p = await ctx.newPage();
    await p.route(`${base}/__marco`, (r) => r.fulfill({ contentType: "text/html", body: marco(ruta) }));
    await p.goto(`${base}/__marco`);
    const app = p.frameLocator("#app");
    const scroll = async (dy, pasos = 40, ms = 50) => {
      await p.mouse.move(CUADRO.ancho / 2, TOPE + SH / 2);
      for (let i = 0; i < pasos; i++) {
        await p.mouse.wheel(0, dy / pasos);
        await esperar(ms);
      }
    };
    // Navega dentro de la app sin recargar (rutas del lado del cliente).
    const ir = async (r) => {
      const fr = p.frames().find((x) => x !== p.mainFrame());
      await fr.evaluate((x) => {
        history.pushState({}, "", x);
        dispatchEvent(new PopStateEvent("popstate"));
      }, r);
    };
    await acciones({ pagina: p, app, pausa: esperar, scroll, ir });
    const video = p.video();
    await ctx.close();
    const destino = join(salida, `${nombre}.webm`);
    renameSync(await video.path(), destino);
    console.log(`toma lista: ${destino}`);
    return destino;
  }

  return { grabar, cerrar: () => navegador.close() };
}
