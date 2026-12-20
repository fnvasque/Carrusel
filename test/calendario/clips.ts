import assert from "node:assert/strict";
import { check } from "../_check.ts";
import { reelTiming } from "../../src/reel/timing.ts";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { Clip, Hook, Step, Cta } from "../../src/templates/index.ts";
import type { CarouselSpec } from "../../src/templates/types.ts";
import { SUBTITULO_BOTTOM, SUBTITULO_BOTTOM_ABAJO, SUBTITULO_ZONA_ALTO, SUBTITULO_ZONA_ALTO_ABAJO } from "../../src/reel/page.ts";
import { borradorASpec } from "../../src/calendario/draft.ts";
import { CLIP_SOMBRA_ABAJO_MIN, CLIP_SOMBRA_ABAJO_RAMPA, ARCHIVO_CLIP_RE, CLIP_BRILLO, CLIP_FADE, CLIP_SOMBRA_ALTO, CLIP_SOMBRA_MIN, archivoClipError, clipsFaltantes, filtroClips, rangosClips, rutaClip } from "../../src/calendario/clips.ts";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Escenas `Clip` del calendario: en qué segundos se ve cada clip y el filtro
 * ffmpeg que los mezcla (puro). La mezcla real se prueba en clips-media.ts.
 */

const spec: CarouselSpec = {
  name: "x",
  slides: [
    { template: Clip, props: { title: "Una foto, 1 anuncio", archivo: "anuncio-1.mp4", format: "reel" } },
    { template: Step, props: { heading: "Sube la foto", format: "reel" } },
    { template: Clip, props: { title: "En uso", archivo: "anuncio-2.mp4", format: "reel" } },
    { template: Cta, props: { title: "Guárdalo", format: "reel" } },
  ],
};
const DIM = { width: 1080, height: 1920, fps: 30 };

check("rangosClips: la escena 0 empieza en 0, las demás tras la transición; la última llega hasta su fin", () => {
  const t = reelTiming([3, 2.5, 4, 3], 0.3, "gancho");
  assert.deepEqual(rangosClips(spec, t), [
    { escena: 0, archivo: "anuncio-1.mp4", inicio: 0, fin: 2.7 },
    { escena: 2, archivo: "anuncio-2.mp4", inicio: 5.2, fin: 8.6 },
  ]);
  const ultimo: CarouselSpec = { name: "y", slides: [spec.slides[1], spec.slides[0]] };
  assert.deepEqual(rangosClips(ultimo, reelTiming([2.5, 3], 0.3, "gancho")), [{ escena: 1, archivo: "anuncio-1.mp4", inicio: 2.5, fin: 5.2 }]);
  assert.deepEqual(rangosClips({ name: "z", slides: [spec.slides[1]] }, reelTiming([2.5], 0.3)), []);
});

check("filtroClips: una entrada por rango (el mismo archivo en dos escenas se abre dos veces), sin fade-in en t = 0", () => {
  const rangos = [
    { escena: 0, archivo: "a.mp4", inicio: 0, fin: 2.7 },
    { escena: 2, archivo: "a.mp4", inicio: 5.2, fin: 8.6 },
  ];
  const f = filtroClips(rangos, DIM);
  assert.ok(f.includes("[1:v]") && f.includes("[2:v]"));
  assert.equal((f.match(/blend=all_mode=lighten/g) ?? []).length, 2);
  assert.ok(f.includes("scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30"));
  assert.ok(f.includes(`colorchannelmixer=rr=${CLIP_BRILLO}:gg=${CLIP_BRILLO}:bb=${CLIP_BRILLO}`));
  assert.ok(f.includes("tpad=stop_mode=clone:stop_duration=2.7"), "el clip corto congela su último cuadro");
  assert.ok(f.includes("tpad=start_duration=5.2:start_mode=add:color=black"), "el segundo clip arranca a los 5.2 s");
  // La cadena de cada clip termina en la parte "[aN][mN]blend=…": ahí van los fundidos y el desplazamiento.
  const [c1, c2] = f.split(";").filter((p) => p.startsWith("[a1][m1]") || p.startsWith("[a2][m2]"));
  assert.ok(!c1.includes("fade=t=in"), "en t = 0 el clip se ve desde el cuadro 0");
  assert.ok(c2.includes(`fade=t=in:st=0:d=${CLIP_FADE}`));
  assert.ok(c1.includes(`fade=t=out:st=${(2.7 - CLIP_FADE).toFixed(3)}:d=${CLIP_FADE}`));
  assert.ok(f.endsWith("format=yuv420p[v]"));
});

check("archivoClipError: solo nombres .mp4 sin rutas", () => {
  assert.equal(archivoClipError("idea-1.mp4"), undefined);
  for (const malo of ["../a.mp4", "a.mov", "a/b.mp4", ".a.mp4", "", 3, "a..b.mp4"]) {
    assert.ok(typeof archivoClipError(malo) === "string", `${JSON.stringify(malo)} debería rechazarse`);
  }
  assert.ok(ARCHIVO_CLIP_RE.test("Anuncio_2.mp4"));
  assert.equal(rutaClip("/c", "2026-10-19", "jue-pm-reel-x", "a.mp4"), "/c/2026-10-19/jue-pm-reel-x/a.mp4");
});

check("clipsFaltantes: antes de renderizar, las rutas de los clips que no están en la caché (sin timing)", () => {
  const dir = mkdtempSync(join(tmpdir(), "clips-cache-"));
  mkdirSync(join(dir, "2026-10-19", "jue-pm-reel-x"), { recursive: true });
  writeFileSync(join(dir, "2026-10-19", "jue-pm-reel-x", "anuncio-1.mp4"), "x");
  const slides = [{ template: "Clip", props: { title: "a", archivo: "anuncio-1.mp4" } }, { template: "Step", props: { heading: "b" } }, { template: "Clip", props: { title: "c", archivo: "anuncio-2.mp4" } }];
  assert.deepEqual(clipsFaltantes(slides, dir, "2026-10-19", "jue-pm-reel-x"), [join(dir, "2026-10-19", "jue-pm-reel-x", "anuncio-2.mp4")]);
  assert.deepEqual(clipsFaltantes(slides.slice(0, 2), dir, "2026-10-19", "jue-pm-reel-x"), []);
  assert.deepEqual(clipsFaltantes([{ template: "Step", props: { heading: "b" } }], dir, "2026-10-19", "otra"), []);
});

check("filtroClips: cada clip lleva una sombra degradada en el tercio superior (multiply con una máscara geq) antes de los fundidos", () => {
  const f = filtroClips([{ escena: 0, archivo: "a.mp4", inicio: 0, fin: 2 }, { escena: 2, archivo: "b.mp4", inicio: 4, fin: 6 }], DIM);
  assert.equal((f.match(/blend=all_mode=multiply/g) ?? []).length, 2);
  assert.equal((f.match(/geq=lum=/g) ?? []).length, 2);
  assert.ok(f.includes(`${Math.round(1920 * CLIP_SOMBRA_ALTO)}`), "la máscara usa la altura de la sombra en píxeles");
  assert.ok(f.includes(String(CLIP_SOMBRA_MIN)));
  // El multiply va antes del fade de salida y del desplazamiento en el tiempo.
  const i1 = f.indexOf("blend=all_mode=multiply"), i2 = f.indexOf("fade=t=out"), i3 = f.indexOf("tpad=start_duration");
  assert.ok(i1 < i2 && i2 < i3);
  assert.equal((f.match(/blend=all_mode=lighten/g) ?? []).length, 2);
});

check("Clip: fondo negro (el blend lighten lo necesita) y cabecera, firma y titular en claro, sin sombra de texto", () => {
  const h = renderToStaticMarkup(createElement(Clip, { title: "Una foto, 1 anuncio", highlight: "1 anuncio", archivo: "a.mp4", format: "reel", serie: "lo-que-construi" }));
  assert.ok(h.includes("background-color:#000000"), "fondo negro, no el papel");
  assert.ok(!h.includes("text-shadow"), "el blend lighten ignora las sombras");
  const serie = /data-brand="serie"[^>]*style="([^"]*)"/.exec(h)![1];
  assert.ok(serie.includes("color:#FFFFFF"), "serie en blanco sobre el video");
  assert.ok(/data-brand="firma".*?color:#FFFFFF/s.test(h), "nombre de la firma en blanco");
});

check("filtroClips: la máscara también oscurece la franja del subtítulo (derivada de las constantes del reel)", () => {
  const f = filtroClips([{ escena: 0, archivo: "a.mp4", inicio: 0, fin: 2 }], DIM);
  const y0 = 1920 - SUBTITULO_ZONA_ALTO;
  assert.ok(SUBTITULO_ZONA_ALTO > SUBTITULO_BOTTOM, "la franja cubre la píldora, no solo su base");
  assert.ok(f.includes(`gt(Y,${y0}),${CLIP_SOMBRA_ABAJO_MIN}`), "bajo y0 el clip se multiplica por el mínimo");
  assert.ok(f.includes(`gt(Y,${y0 - CLIP_SOMBRA_ABAJO_RAMPA})`), "con rampa hacia arriba");
  // A media escala (540×960) la franja se escala con el alto.
  const m = filtroClips([{ escena: 0, archivo: "a.mp4", inicio: 0, fin: 2 }], { width: 540, height: 960, fps: 30 });
  assert.ok(m.includes(`gt(Y,${960 - Math.round(SUBTITULO_ZONA_ALTO / 2)}),`));
});

check("filtroClips: con la zona «abajo» la franja oscura solo cubre el subtítulo bajo", () => {
  const f = filtroClips([{ escena: 0, archivo: "a.mp4", inicio: 0, fin: 2 }], DIM, SUBTITULO_ZONA_ALTO_ABAJO);
  assert.ok(SUBTITULO_ZONA_ALTO_ABAJO > SUBTITULO_BOTTOM_ABAJO && SUBTITULO_ZONA_ALTO_ABAJO < SUBTITULO_ZONA_ALTO);
  assert.ok(f.includes(`gt(Y,${1920 - SUBTITULO_ZONA_ALTO_ABAJO}),${CLIP_SOMBRA_ABAJO_MIN}`));
  assert.ok(!f.includes(`gt(Y,${1920 - SUBTITULO_ZONA_ALTO}),`));
});

check("Clip: el titular compacto (episodios) es más chico que el del calendario, que sigue igual", () => {
  const t = "Construí un bot que responde correos";
  const px = (compacto?: boolean) => Number(/<h1[^>]*font-size:(\d+)px/.exec(renderToStaticMarkup(createElement(Clip, { title: t, archivo: "a.mp4", format: "reel", compacto })))![1]);
  assert.ok(px(true) <= 100, "compacto: hasta 100 px");
  assert.ok(px() > px(true), "el calendario conserva su tamaño");
});

check("Hook con hookVideo en el reel va oscuro (el video se mezcla debajo en lighten); sin hookVideo o en carrusel, papel", () => {
  const b: any = {
    name: "t", serie: "por-donde-partir",
    slides: [
      { template: "Hook", props: { title: "Esto cambia tu trabajo", highlight: "trabajo" } },
      { template: "Cta", props: { title: "Guárdalo", reason: "Para después", handle: "@x" } },
    ],
    hookVideo: { prompt: "a".repeat(60) },
  };
  const reel = borradorASpec(b, { format: "reel" });
  assert.equal(reel.slides[0].props.oscuro, true);
  assert.equal(reel.slides[1].props.oscuro, undefined);
  const h = renderToStaticMarkup(createElement(Hook, reel.slides[0].props as any));
  assert.ok(h.includes("data-oscuro") && h.includes("background-color:#000000"));
  assert.equal(borradorASpec(b, { format: "post" }).slides[0].props.oscuro, undefined);
  const { hookVideo: _h, ...sin } = b;
  assert.equal(borradorASpec(sin, { format: "reel" }).slides[0].props.oscuro, undefined);
});
