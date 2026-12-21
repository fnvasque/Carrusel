import assert from "node:assert/strict";
import { check, checkAsync, done } from "./_check.ts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { conNarracion, NARRACION_MARGEN, reelTiming, segundosDeLectura, specTiming } from "../src/reel/timing.ts";
import { tiemposDeLectura } from "../src/calendario/qa.ts";
import { ffmpegArgs, GANANCIA_VOZ, MUSICA_BAJO_VOZ, NIVEL_VOZ, PULIDO_VOZ } from "../src/reel/capture.ts";
import { inicioVoces, VOZ_ENTRADA } from "../src/reel/renderReel.ts";
import { narrarDesdeArchivos, parseVoz, segundosEstimados, VOCES, VOZ_DEFECTO } from "../src/reel/voz.ts";
import { buildReelPage, subtitulo, SUBTITULO_BOTTOM, SUBTITULO_BOTTOM_ABAJO, SUBTITULO_SIZE_ABAJO, SUBTITULO_COLA, SUBTITULO_MAX_CHARS, SUBTITULO_MAX_PALABRAS, SUBTITULO_SIZE, partirParejo, tiemposTrozos, trozosSubtitulo } from "../src/reel/page.ts";
import { Hook, Screen, Cta } from "../src/templates/index.ts";
import { applyBrandStyle } from "../src/render/background.ts";
import { REEL_SAFE_BOTTOM, SUBTITULO_RESERVA, contentHeight, subtituloReserve } from "../src/templates/layout.ts";
import type { CarouselSpec } from "../src/templates/types.ts";

/**
 * Narración de los reels (pivote 2026-10-17), sin Chromium ni Kokoro: cada
 * escena narrada dura al menos su voz, las voces entran en el segundo de su
 * escena, ffmpeg mezcla la música baja con las voces, el subtítulo se pinta
 * solo con narración y las voces válidas son las de Kokoro en español.
 * Uso: npm test
 */

const spec: CarouselSpec = {
  name: "voz-test",
  pace: "gancho",
  slides: [
    { template: Hook, props: { title: "ChatGPT te recuerda pagar la luz", highlight: "te recuerda", narracion: "Esto lo hizo ChatGPT solo, cada mes." } },
    { template: Screen, props: { app: "ChatGPT", prompt: "Avísame cada 1 del mes: pagar la luz", respuesta: "Listo. Te lo recordaré el día 1 de cada mes.", narracion: "Le escribes esto una vez y ChatGPT te lo recuerda todos los meses, sin que vuelvas a pensarlo." } },
    { template: Cta, props: { title: "Mándaselo a quien siempre olvida pagar", highlight: "Mándaselo", handle: "ia.punto.es" } },
  ],
};

check("conNarracion: alarga solo las escenas narradas, hasta voz + margen, y nunca acorta", () => {
  assert.deepEqual(conNarracion([3, 2, 4]), [3, 2, 4]);
  assert.deepEqual(conNarracion([3, 2, 4], [1, 5, undefined]), [3, +(5 + NARRACION_MARGEN).toFixed(2), 4]);
  assert.deepEqual(conNarracion([3, 2, 4], [undefined, undefined, undefined]), [3, 2, 4]);
  assert.throws(() => conNarracion([3], [0]), /escena 1/);
  assert.throws(() => conNarracion([3], [-1]), /escena 1/);
});

check("specTiming: con narracion el hook se pasa de su tope de 3 s y el total crece", () => {
  const sin = specTiming(spec);
  assert.ok(sin.scenes[0].dur <= 3, "hook en gancho ≤ 3 s sin voz");
  const con = specTiming(spec, { narracion: [4.2, 6.0, undefined] });
  assert.equal(con.scenes[0].dur, +(4.2 + NARRACION_MARGEN).toFixed(2));
  assert.equal(con.scenes[1].dur, +(6.0 + NARRACION_MARGEN).toFixed(2));
  assert.equal(con.scenes[2].dur, sin.scenes[2].dur, "la escena sin voz no cambia");
  assert.ok(con.total > sin.total);
});

check("specTiming: con lectura la escena narrada dura también su tiempo de lectura y pasa el QA", () => {
  // Caso del reel del lunes 2026-10-26: prompt + respuesta suman 22 palabras y la voz dura 7,75 s.
  const lunes: CarouselSpec = {
    ...spec,
    slides: [
      spec.slides[0],
      { template: Screen, props: { app: "Claude", prompt: "Resume esta planilla para mi gerente. Revisa cada cifra y dime cuál no aparece.", respuesta: "La de devoluciones no está en la planilla.", narracion: "Subes la planilla." } },
      spec.slides[2],
    ],
  };
  const narracion = [4.2, 7.75, undefined];
  const soloVoz = specTiming(lunes, { narracion });
  assert.equal(soloVoz.scenes[1].dur, 8.5);
  assert.equal(tiemposDeLectura(lunes, 2.5, 1.5, soloVoz.scenes.map((s) => s.dur)).length, 1, "sin lectura, el QA la rechaza");
  const con = specTiming(lunes, { narracion, lectura: { palabrasPorSegundo: 2.5, minSegundos: 1.5 } });
  assert.equal(con.scenes[1].dur, 8.8, "22 palabras ÷ 2,5");
  assert.deepEqual(tiemposDeLectura(lunes, 2.5, 1.5, con.scenes.map((s) => s.dur)), []);
  assert.equal(con.scenes[0].dur, soloVoz.scenes[0].dur, "la voz larga sigue mandando en el hook");
  assert.equal(con.scenes[2].dur, soloVoz.scenes[2].dur, "la escena sin voz no cambia");
  // Redondeo hacia arriba: 7 palabras a 3 por segundo son 2,333… s y la escena no puede quedar en 2,33.
  assert.ok(segundosDeLectura({ text: "uno dos tres cuatro cinco seis siete" }, 3, 0) >= 7 / 3);
  assert.equal(segundosDeLectura({ text: "hola" }, 2.5, 1.5), 1.5, "piso mínimo");
});

check("inicioVoces: cada voz empieza con su escena (+ media transición salvo la 0) + VOZ_ENTRADA", () => {
  const t = reelTiming([4, 5, 3], 0.3, "gancho");
  const inicios = inicioVoces(t, ["a", "b", undefined]);
  assert.equal(inicios[0], VOZ_ENTRADA);
  assert.equal(inicios[1], +(t.scenes[1].start + 0.15 + VOZ_ENTRADA).toFixed(3));
  assert.ok(Number.isNaN(inicios[2]), "sin narración no hay inicio");
});

check("ffmpegArgs: sin voces es el mux de siempre; con voces baja la música, retrasa cada voz y mezcla sin normalizar", () => {
  const t = reelTiming([4, 5], 0.3, "gancho");
  const solo = ffmpegArgs(t, "out.mp4", "musica.mp3");
  assert.ok(solo.join(" ").includes("afade=t=out"));
  assert.ok(!solo.join(" ").includes("amix"));
  const mezcla = ffmpegArgs(t, "out.mp4", "musica.mp3", [
    { path: "v0.wav", start: 0.2 },
    { path: "v1.wav", start: 4.05 },
  ]);
  const fc = mezcla[mezcla.indexOf("-filter_complex") + 1];
  assert.ok(fc.includes(`[1:a]volume=${MUSICA_BAJO_VOZ}`), "música baja");
  assert.ok(fc.includes(`volume=${GANANCIA_VOZ},adelay=200:all=1[v0]`), "voz 0 a los 200 ms");
  assert.ok(fc.includes("adelay=4050:all=1[v1]"), "voz 1 a los 4050 ms");
  assert.ok(fc.includes("amix=inputs=3:duration=longest:dropout_transition=0:normalize=0"), "3 pistas sin normalizar");
  assert.ok(fc.endsWith(`atrim=0:${(t.frames / t.fps).toFixed(3)}[aud]`), "recortado al video");
  assert.deepEqual(mezcla.filter((a) => a === "-i").length, 4, "stdin + música + 2 voces");
  // Sin música: solo voces, también mezcladas (una pista).
  const sinMusica = ffmpegArgs(t, "out.mp4", undefined, [{ path: "v0.wav", start: 0 }]);
  assert.ok(sinMusica[sinMusica.indexOf("-filter_complex") + 1].includes("amix=inputs=1"));
  assert.throws(() => ffmpegArgs(t, "out.mp4", "m.mp3", [{ path: "v.wav", start: -1 }]), /segundo inválido/);
});

check("trozosSubtitulo: una frase por trozo (como en el cine); las largas se parten en comas o en ≤ 10 palabras / ≤ 48 caracteres", () => {
  assert.deepEqual(trozosSubtitulo(""), []);
  assert.deepEqual(trozosSubtitulo("Hola"), ["Hola"]);
  const t = trozosSubtitulo("Este aviso lo manda ChatGPT solo, cada mes. Mira cómo se hace.");
  assert.deepEqual(t, ["Este aviso lo manda ChatGPT solo, cada mes.", "Mira cómo se hace."]);
  assert.deepEqual(
    trozosSubtitulo("Le escribes esto una sola vez, y te contesta que ya quedó programado. El día uno te llega el aviso, sin abrir nada."),
    ["Le escribes esto una sola vez,", "y te contesta que ya quedó programado.", "El día uno te llega el aviso, sin abrir nada."],
  );
  for (const x of t) {
    assert.ok(x.split(" ").length <= SUBTITULO_MAX_PALABRAS, x);
    assert.ok(x.length <= SUBTITULO_MAX_CHARS + 6, x);
  }
  // Una frase larga sin puntuación se parte por palabras.
  const largo = trozosSubtitulo("uno dos tres cuatro cinco seis siete ocho nueve diez once doce");
  assert.ok(largo.length >= 2 && largo.every((x) => x.split(" ").length <= SUBTITULO_MAX_PALABRAS));
  assert.equal(largo.join(" "), "uno dos tres cuatro cinco seis siete ocho nueve diez once doce", "no pierde palabras");
});

check("trozosSubtitulo: una frase larga se parte pareja, sin una palabra suelta al final", () => {
  assert.deepEqual(trozosSubtitulo("Mi primera app de finanzas aceptaba datos de cualquiera."), ["Mi primera app de finanzas", "aceptaba datos de cualquiera."]);
  assert.deepEqual(trozosSubtitulo("Según mi app, yo gastaba en café casi seis veces más de lo real."), ["Según mi app,", "yo gastaba en café casi", "seis veces más de lo real."]);
  const p = partirParejo("uno dos tres cuatro cinco seis siete ocho nueve diez once".split(" "));
  assert.equal(p.length, 2, "el mínimo de trozos");
  assert.ok(p.every((x) => x.split(" ").length >= 5), "parejos, no 10 + 1");
  assert.deepEqual(partirParejo(["palabraLarguisimaQueNoCabeEnUnSubtituloDeNingunaFormaPosible", "fin"]), ["palabraLarguisimaQueNoCabeEnUnSubtituloDeNingunaFormaPosible", "fin"]);
  assert.deepEqual(partirParejo([]), []);
});

check("tiemposTrozos: continuos, proporcionales al texto, desde el inicio de la voz hasta su fin + cola", () => {
  const tt = tiemposTrozos(["Este aviso lo manda ChatGPT solo, cada mes.", "Mira cómo se hace.", "Ya."], 0.2, 4.0);
  assert.equal(tt[0].at, 0.2);
  assert.equal(tt[0].hasta, tt[1].at);
  assert.equal(tt[1].hasta, tt[2].at);
  assert.equal(tt[2].hasta, +(0.2 + 4.0 + SUBTITULO_COLA).toFixed(3));
  assert.ok(tt[0].hasta - tt[0].at > tt[1].hasta - tt[1].at, "el trozo más largo dura más");
  // La cola del último trozo no pasa del tope (el fin del reel): si no, la animación dura más que el reel.
  const topado = tiemposTrozos(["Este aviso lo manda ChatGPT solo, cada mes.", "Ya."], 0.2, 4.0, 4.25);
  assert.equal(topado[1].hasta, 4.25);
  assert.equal(tiemposTrozos(["Ya."], 0.2, 1.0, 9)[0].hasta, +(0.2 + 1.0 + SUBTITULO_COLA).toFixed(3), "un tope holgado no cambia nada");
  assert.deepEqual(tiemposTrozos([], 0, 1), []);
  assert.throws(() => tiemposTrozos(["a"], -1, 1), /inválidos/);
  assert.throws(() => tiemposTrozos(["a"], 0, 0), /inválidos/);
});

check("subtitulo: píldora tinta al 88 % con texto blanco, sin sombra, un trozo a la vez con tiempos; sin voz, el texto entero", () => {
  assert.equal(subtitulo(undefined), "");
  assert.equal(subtitulo("   "), "");
  assert.equal(subtitulo(42), "");
  const sinVoz = subtitulo("Esto lo hizo  ChatGPT <solo> & \"ya\"");
  assert.equal((sinVoz.match(/data-sub-trozo/g) ?? []).length, 1, "sin voz: un solo trozo");
  assert.ok(sinVoz.includes("Esto lo hizo ChatGPT &lt;solo&gt; &amp; &quot;ya&quot;"), "espacios colapsados y HTML escapado");
  assert.ok(!sinVoz.includes("data-sub-at"), "sin tiempos");
  assert.ok(sinVoz.includes(`bottom:${SUBTITULO_BOTTOM}px`));
  assert.ok(sinVoz.includes("background:rgba(17,17,17,0.88)"), "píldora tinta al 88 %");
  assert.ok(sinVoz.includes("color:#FFFFFF"), "texto blanco");
  assert.ok(!sinVoz.includes("text-shadow"), "sin sombra de texto");
  assert.ok(/border-radius:\d+px/.test(sinVoz) && /padding:\d+px \d+px/.test(sinVoz), "píldora redondeada con relleno horizontal");
  const conVoz = subtitulo("Este aviso lo manda ChatGPT solo, cada mes. Mira cómo se hace.", undefined, { start: 0.2, segundos: 4 });
  assert.equal((conVoz.match(/data-sub-trozo/g) ?? []).length, 2);
  assert.ok(/data-sub-at="0.2" data-sub-hasta="[\d.]+"/.test(conVoz));
  // Ninguna comilla doble dentro de los style="…" (una fuente como "Segoe UI" cortaba el atributo).
  for (const m of conVoz.matchAll(/style="([^"]*)"/g)) assert.ok(!/["]/.test(m[1]));
  assert.ok(new RegExp(`font-size:${SUBTITULO_SIZE}px`).test(conVoz));
  assert.ok(SUBTITULO_BOTTOM >= REEL_SAFE_BOTTOM + 40, "sobre la zona que tapa la interfaz de Instagram y sobre la fuente al pie");
  const conFuente = subtitulo("Hola a todos", "Fuente: help.openai.com");
  const m = /bottom:(\d+)px/.exec(conFuente)!;
  assert.ok(Number(m[1]) > SUBTITULO_BOTTOM, "sube sobre la fuente");
  // Con el interruptor `subtitulos` encendido (desde 2026-11-02 van apagados por defecto).
  assert.equal(subtituloReserve("reel", "Hola", true), SUBTITULO_RESERVA);
  assert.equal(subtituloReserve("post", "Hola", true), 0);
  assert.equal(subtituloReserve("reel", "  ", true), 0);
  assert.equal(contentHeight("reel", undefined, "Hola", true), contentHeight("reel") - SUBTITULO_RESERVA);
});

check("subtítulos apagados (por defecto): sin reserva y el contenido usa esa altura", () => {
  assert.equal(subtituloReserve("reel", "Hola"), 0);
  assert.equal(subtituloReserve("reel", "Hola", false), 0);
  assert.equal(contentHeight("reel", undefined, "Hola"), contentHeight("reel"));
  assert.equal(contentHeight("reel", undefined, "Hola", false), contentHeight("reel"));
});

await checkAsync("buildReelPage: sin `subtitulos` no pinta data-subtitulo (la voz sigue); con `subtitulos: true` sí", async () => {
  const t = specTiming(spec);
  const apagado = await buildReelPage(spec, t, { voces: [{ start: 0.2, segundos: 3 }, { start: 3.5, segundos: 4 }, undefined] });
  assert.ok(!apagado.includes("data-subtitulo"), "sin subtítulo por defecto");
  assert.ok(!apagado.includes(`data-sub-trozo=""`), "sin trozos (el runtime los busca, pero no hay)");
  const encendido = await buildReelPage({ ...spec, defaults: { ...spec.defaults, subtitulos: true } }, t, { voces: [{ start: 0.2, segundos: 3 }, { start: 3.5, segundos: 4 }, undefined] });
  assert.equal((encendido.match(/data-subtitulo=""/g) ?? []).length, 2, "una por escena narrada");
});

await checkAsync("buildReelPage: el subtítulo de la voz que termina con el reel no se apaga después del final", async () => {
  // Reel que termina en una escena narrada (como un episodio, que no lleva Cta) y cuya voz llega al final.
  const sinCta = { ...spec, slides: spec.slides.slice(0, 2), defaults: { ...spec.defaults, subtitulos: true } };
  const t = specTiming(sinCta);
  const html = await buildReelPage(sinCta, t, { voces: [undefined, { start: t.total - 1, segundos: 1 }] });
  const hastas = [...html.matchAll(/data-sub-hasta="([\d.]+)"/g)].map((m) => Number(m[1]));
  assert.ok(hastas.length > 0, "hay trozos con tiempos");
  assert.ok(hastas.every((h) => h <= t.total), `ningún trozo pasa de ${t.total} s: ${hastas.join(", ")}`);
});

check("Hook en reel: no pinta la tarjeta de resultado (la respuesta va en la escena 2); en post sí", () => {
  const props = { title: "Que tu gerente no vea una cifra inventada", highlight: "cifra inventada", app: "Claude", modo: "respuesta" as const, resultado: "Revisé las 6 cifras: 5 están en tu planilla." };
  const reel = renderToStaticMarkup(createElement(Hook, { ...props, format: "reel" }));
  assert.ok(!reel.includes("data-resultado"), "reel sin tarjeta");
  assert.ok(!reel.includes("Revisé las 6 cifras"), "reel sin el texto del resultado");
  const sinRes = renderToStaticMarkup(createElement(Hook, { title: props.title, highlight: props.highlight, format: "reel" }));
  const tam = (h: string) => Number(/<h1[^>]*font-size:(\d+)px/.exec(h)![1]);
  assert.equal(tam(reel), tam(sinRes), "el titular no se achica como pie de foto");
  const post = renderToStaticMarkup(createElement(Hook, props));
  assert.ok(post.includes('data-resultado="respuesta"'), "post conserva la tarjeta");
});

check("voz: VOZ_DEFECTO es em_alex, parseVoz acepta las 3 de Kokoro y rechaza el resto; estimación por palabras", () => {
  assert.equal(VOZ_DEFECTO, "em_alex");
  assert.deepEqual([...VOCES], ["em_alex", "em_santa", "ef_dora"]);
  for (const v of VOCES) assert.equal(parseVoz(v), v);
  assert.throws(() => parseVoz("onyx"), /La voz "onyx" no existe/);
  assert.throws(() => parseVoz(undefined), /no existe/);
  // 29 palabras ≈ 9,8 s medidos con em_alex: la estimación queda cerca (±1,5 s).
  const est = segundosEstimados("Esto lo hizo ChatGPT solo, cada mes. Escribe: avísame cada uno del mes, pagar la luz. Y listo: te llega el aviso solo. Mándaselo a quien siempre olvida pagar.");
  assert.ok(Math.abs(est - 9.8) < 1.5, `estimación ${est}`);
  assert.equal(segundosEstimados("Hola"), 1.0, "mínimo 1 s");
});

check("applyBrandStyle: el fondo IA pide papel gris cálido claro, no el casi negro del look lima", () => {
  const p = applyBrandStyle("escritorio");
  assert.ok(p.includes("light warm grey paper"), "papel gris cálido claro");
  assert.ok(!/near-black|#06060A/i.test(p), "sin el fondo casi negro");
  assert.equal(applyBrandStyle("escritorio", false), "escritorio");
});

check("narrarDesdeArchivos usa el archivo y su duración", () => {
  const r = narrarDesdeArchivos(["hola mundo", undefined], ["/x/a.mp3", "/x/b.mp3"], () => 2.5);
  assert.deepEqual(r, [{ path: "/x/a.mp3", segundos: 2.5 }, undefined]);
});

check("narrarDesdeArchivos lanza si falta el audio de una escena narrada", () => {
  assert.throws(() => narrarDesdeArchivos([undefined, "texto"], [undefined, undefined], () => 1), /falta el audio de la escena 2/);
});

check("ffmpegArgs: cada voz entra y sale con fundido corto; la mezcla de solo voces queda a −14 LUFS", () => {
  const t = reelTiming([4, 5], 0.3, "gancho");
  const fc = (a: string[]) => a[a.indexOf("-filter_complex") + 1];
  const mezcla = fc(ffmpegArgs(t, "out.mp4", undefined, [{ path: "v0.wav", start: 0.2 }, { path: "v1.wav", start: 4 }]));
  assert.equal(mezcla.split(PULIDO_VOZ).length - 1, 2, "una vez por voz");
  assert.ok(mezcla.includes(`${PULIDO_VOZ},volume=${GANANCIA_VOZ},adelay=200:all=1[v0]`), "el pulido va antes de colocar la voz");
  assert.ok(/afade=t=in:d=0\.015/.test(PULIDO_VOZ) && /areverse,afade=t=in:d=0\.08,areverse/.test(PULIDO_VOZ), "15 ms de entrada, 80 ms de salida");
  assert.ok(mezcla.includes(`normalize=0,${NIVEL_VOZ},apad`), "nivel tras la mezcla");
  assert.ok(NIVEL_VOZ.includes("I=-14") && NIVEL_VOZ.includes("aresample=48000"));
  // Con música no hay loudnorm (subiría la música en las pausas), pero las voces sí se pulen.
  const conMusica = fc(ffmpegArgs(t, "out.mp4", "m.mp3", [{ path: "v0.wav", start: 0.2 }]));
  assert.ok(!conMusica.includes("loudnorm") && conMusica.includes(PULIDO_VOZ));
  // Sin voces, la música sigue tal cual: ni pulido ni loudnorm.
  const solo = ffmpegArgs(t, "out.mp4", "m.mp3").join(" ");
  assert.ok(!solo.includes("loudnorm") && !solo.includes("areverse"));
});

check("subtitulo: con base «abajo» la píldora baja a SUBTITULO_BOTTOM_ABAJO (episodios)", () => {
  assert.ok(SUBTITULO_BOTTOM_ABAJO < SUBTITULO_BOTTOM);
  assert.ok(subtitulo("Hola a todos", undefined, undefined, Infinity, SUBTITULO_BOTTOM_ABAJO).includes(`bottom:${SUBTITULO_BOTTOM_ABAJO}px`));
  assert.ok(subtitulo("Hola a todos").includes(`bottom:${SUBTITULO_BOTTOM}px`), "por defecto, la de siempre");
  assert.ok(SUBTITULO_SIZE_ABAJO < SUBTITULO_SIZE, "abajo, letra más chica");
  const abajo = subtitulo("Hola a todos", undefined, undefined, Infinity, SUBTITULO_BOTTOM_ABAJO, SUBTITULO_SIZE_ABAJO);
  assert.ok(abajo.includes(`font-size:${SUBTITULO_SIZE_ABAJO}px`) && abajo.includes(`height:${Math.round(SUBTITULO_SIZE_ABAJO * 1.2 * 2)}px`));
});

await done();
