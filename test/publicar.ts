import { check, checkAsync, done } from "./_check.ts";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { commitYVerificar, deshacerCommit, exigirDirRender, planVacio, problemasEpisodio, programar, subidaDe, type DepsProgramar } from "../src/publicar/programar.ts";
import { leerManifiesto } from "../src/calendario/render.ts";
import { piezasCercanas, proximoHueco, resolverCuando, semanaDe } from "../src/publicar/hueco.ts";
import type { Pieza, Plan } from "../src/calendario/plan.ts";
import { PlanSchema } from "../src/calendario/plan.ts";
import { parseBorrador } from "../src/calendario/draft.ts";
import { inspeccionarVideo, problemasVideo, type InfoVideo } from "../src/publicar/video.ts";
import { armarPieza, borradorDe, idDe, insertarPieza, problemasCaption } from "../src/publicar/pieza.ts";

const igual = (a: unknown, b: unknown): void => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} != ${JSON.stringify(b)}`);
};
const lanza = (fn: () => unknown, texto: string): void => {
  try {
    fn();
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (!m.includes(texto)) throw new Error(`mensaje sin «${texto}»: ${m}`);
    return;
  }
  throw new Error("no lanzó");
};

check("proximoHueco: 14:20 Chile + 15 min → 15:00", () => {
  igual(proximoHueco(new Date("2026-11-03T17:20:00Z")), { dia: "2026-11-03", hora: "15:00" });
});

check("proximoHueco: 14:15 Chile exactas → 14:30", () => {
  igual(proximoHueco(new Date("2026-11-03T17:15:00Z")), { dia: "2026-11-03", hora: "14:30" });
});

check("proximoHueco: domingo 23:50 cruza a lunes 00:30 y semanaDe es el lunes", () => {
  igual(proximoHueco(new Date("2026-11-09T02:50:00Z")), { dia: "2026-11-09", hora: "00:30" });
  igual(semanaDe("2026-11-09"), "2026-11-09");
  igual(semanaDe("2026-11-08"), "2026-11-02");
});

check("resolverCuando: hora que no es :00/:30 lanza", () => {
  lanza(() => resolverCuando("2026-11-05 19:15", new Date("2026-11-03T12:00:00Z")), "HH:00 o HH:30");
});

check("resolverCuando: hora pasada lanza «ya pasó»", () => {
  lanza(() => resolverCuando("2026-11-01 19:00", new Date("2026-11-03T12:00:00Z")), "ya pasó");
});

check("resolverCuando: «ahora» y fecha futura válida", () => {
  const ahora = new Date("2026-11-03T17:20:00Z");
  igual(resolverCuando("ahora", ahora), { dia: "2026-11-03", hora: "15:00" });
  igual(resolverCuando("2026-11-05 19:30", ahora), { dia: "2026-11-05", hora: "19:30" });
});

check("piezasCercanas: ventana de 120 min en el mismo día", () => {
  const p = [{ id: "a", dia: "2026-11-05", hora: "13:00" }] as Pieza[];
  igual(piezasCercanas(p, "2026-11-05", "14:30"), ["a"]);
  igual(piezasCercanas(p, "2026-11-05", "15:00"), []);
  igual(piezasCercanas(p, "2026-11-06", "13:00"), []);
});

const HOOK = "Hice este video en 2 días, sin saber animar";
const planFixture = (): Plan =>
  PlanSchema.parse({
    semana: "2026-11-02",
    zona: "America/Santiago",
    experimento: null,
    piezas: [
      {
        id: "vie-reel-otra", dia: "2026-11-06", hora: "10:00", formato: "reel", arquetipo: "atemporal", senal: "retencion",
        tema: "", pilar: "trabajo", hook: { categoria: "x", texto: "x", score: 1 }, emocion: "curiosidad", entregable: "x",
        fraseAmigo: "x", lectorFrio: { intentos: 0, resultado: "manual", notas: "" }, origen: { fichas: [], referencias: [] },
        caption: "x", borrador: "vie-reel-otra.json",
      },
    ],
  });
const piezaNueva = (id = "jue-reel-x"): Pieza =>
  armarPieza({ id, dia: "2026-11-05", hora: "19:00", hook: HOOK, caption: "Hola #ia", hoy: "2026-11-03" });

check("idDe: día de la semana, reel y slug sin tildes", () => {
  igual(idDe("2026-11-05", HOOK), "jue-reel-hice-este-video-en-2-dias-sin-saber-animar");
});

check("idDe: hook de 200 caracteres da id ≤ 80 sin guion final", () => {
  const id = idDe("2026-11-05", "palabra ".repeat(25));
  if (id.length > 80 || id.endsWith("-") || !/^[a-z0-9-]{3,80}$/.test(id)) throw new Error(id);
});

check("insertarPieza: el plan sigue válido, ordenado y la pieza queda hecha a mano", () => {
  const plan = insertarPieza(planFixture(), piezaNueva());
  PlanSchema.parse(plan);
  igual(plan.piezas.map((p) => p.id), ["jue-reel-x", "vie-reel-otra"]);
  const p = plan.piezas[0];
  if (p.parametros?.hechaAMano !== true || p.parametros.origen !== "publicar") throw new Error("parametros");
  igual(p.lectorFrio, { intentos: 0, resultado: "manual", notas: "Pieza publicada con /publicar (2026-11-03), fuera del planificador." });
  igual([p.hook.score, p.estado, p.borrador], [0, "planificado", "jue-reel-x.json"]);
});

check("insertarPieza: no muta el plan y un id repetido lanza", () => {
  const plan = planFixture();
  const nuevo = insertarPieza(plan, piezaNueva());
  igual(plan.piezas.length, 1);
  lanza(() => insertarPieza(nuevo, piezaNueva()), "id repetido: jue-reel-x");
});

check("borradorDe: pasa parseBorrador", () => {
  const b = parseBorrador(JSON.stringify(borradorDe("jue-reel-x", HOOK)));
  igual([b.name, b.pillar, b.angle, b.slides.length], ["jue-reel-x", "trabajo", HOOK, 1]);
});

check("problemasCaption: largo y exceso de hashtags", () => {
  igual(problemasCaption("a".repeat(2201)).length, 1);
  igual(problemasCaption(Array.from({ length: 31 }, (_, i) => `#t${i}`).join(" ")).length, 1);
  igual(problemasCaption("Hola #ia"), []);
});

const infoV = (o: Partial<InfoVideo> = {}): InfoVideo => ({ ancho: 1080, alto: 1920, duracionMs: 30000, codec: "h264", tieneAudio: true, ...o });

check("problemasVideo: horizontal da error «vertical»", () => {
  const r = problemasVideo(infoV({ ancho: 1920, alto: 1080 }));
  if (!r.errores.some((e) => e.includes("vertical"))) throw new Error(JSON.stringify(r));
});

check("problemasVideo: 1080x1920 de 30 s h264 no da errores ni avisos", () => {
  igual(problemasVideo(infoV()), { errores: [], avisos: [] });
});

check("problemasVideo: 2 s da error; 3 s y 900 s pasan", () => {
  igual(problemasVideo(infoV({ duracionMs: 2000 })).errores.length, 1);
  igual(problemasVideo(infoV({ duracionMs: 3000 })).errores.length, 0);
  igual(problemasVideo(infoV({ duracionMs: 900000 })).errores.length, 0);
  igual(problemasVideo(infoV({ duracionMs: 901000 })).errores.length, 1);
});

check("problemasVideo: 120 s da aviso (no error); 90 s no avisa", () => {
  const r = problemasVideo(infoV({ duracionMs: 120000 }));
  igual(r.errores, []);
  igual(r.avisos.length, 1);
  igual(problemasVideo(infoV({ duracionMs: 90000 })).avisos, []);
});

check("problemasVideo: 1080x1350 da aviso de aspecto; 1080x1900 (±2 %) no", () => {
  const r = problemasVideo(infoV({ alto: 1350 }));
  igual(r.errores, []);
  igual(r.avisos.length, 1);
  if (!r.avisos[0].includes("9:16")) throw new Error(r.avisos[0]);
  igual(problemasVideo(infoV({ alto: 1900 })).avisos, []);
});

check("problemasVideo: vp9 da error; hevc pasa", () => {
  igual(problemasVideo(infoV({ codec: "vp9" })).errores.length, 1);
  igual(problemasVideo(infoV({ codec: "hevc" })).errores, []);
});

// ---------- programar (deps falsas: sin ffmpeg, red ni git) ----------
const AHORA = new Date("2026-11-03T17:20:00Z");
const CAPTION = "Hola, así lo hice.\n\n#ia #trabajo";
const infoOk: InfoVideo = { ancho: 1080, alto: 1920, duracionMs: 30000, codec: "h264", tieneAudio: true };

interface Entorno { outRoot: string; kb: string; video: string; orden: string[]; eventos: string[]; deps: DepsProgramar }
function entorno(o: { semanas?: string[]; ahora?: Date; commit?: () => Promise<void>; info?: InfoVideo; candadoOcupado?: boolean; deshacer?: (msg: string) => Promise<"revertido" | "subido" | "nada">; render?: Record<string, { estado?: string }> } = {}): Entorno {
  const base = mkdtempSync(join(tmpdir(), "publicar-test-"));
  const outRoot = join(base, "out");
  const kb = join(base, "kb");
  mkdirSync(outRoot, { recursive: true });
  for (const s of o.semanas ?? ["2026-11-02"]) {
    const dir = join(kb, "_calendario", s);
    mkdirSync(dir, { recursive: true });
    const plan = planFixture();
    writeFileSync(join(dir, "plan.json"), JSON.stringify({ ...plan, semana: s, piezas: s === "2026-11-02" ? plan.piezas : [] }, null, 2));
  }
  const video = join(base, "video.mp4");
  writeFileSync(video, "video de mentira");
  const orden: string[] = [];
  const eventos: string[] = [];
  const deps: DepsProgramar = {
    outRoot,
    kbCalendario: kb,
    ahora: () => o.ahora ?? AHORA,
    pull: async () => void orden.push("pull"),
    commit: async (paths, msg) => {
      // Review Focus 1: al llegar al commit, la carpeta final ya tiene manifiesto válido y el plan ya trae la pieza.
      const dirSem = join(outRoot, "2026-11-02");
      const finales = existsSync(dirSem) ? readdirSync(dirSem).filter((f) => !f.startsWith(".") && !f.includes(".tmp-")) : [];
      const manifiesto = finales.length === 1 ? await leerManifiesto(join(dirSem, finales[0])) : undefined;
      const enPlan = (JSON.parse(readFileSync(join(kb, "_calendario", "2026-11-02", "plan.json"), "utf8")) as Plan).piezas.some((p) => p.id === finales[0]);
      orden.push(`commit:${manifiesto && enPlan ? "con-carpeta" : "sin-carpeta"}:${paths.length}`);
      if (!msg) throw new Error("commit sin mensaje");
      if (o.commit) await o.commit();
    },
    deshacer: async (msg) => {
      eventos.push("deshacer");
      return (await o.deshacer?.(msg)) ?? "revertido";
    },
    candado: async () => {
      if (o.candadoOcupado) return undefined;
      eventos.push("candado");
      return async () => void eventos.push("suelta");
    },
    render: async () => (orden.push("render"), eventos.push("render"), { ok: true, salida: "ok" }),
    leerRender: async () => o.render,
    desindexar: async (paths) => void eventos.push(`desindexar:${paths.length}`),
    inspeccionar: async () => o.info ?? infoOk,
    extraer: async (_r, dir) => {
      orden.push("extraer");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "cover.jpg"), "jpeg");
      writeFileSync(join(dir, "story.jpg"), "jpeg");
      return { cover: join(dir, "cover.jpg"), story: join(dir, "story.jpg"), clave: [] };
    },
  };
  return { outRoot, kb, video, orden, eventos, deps };
}
const ARGS = { cuando: "2026-11-05 19:00", hook: HOOK, caption: CAPTION, dryRun: false };
const planDe = (e: Entorno, s = "2026-11-02"): Plan => JSON.parse(readFileSync(join(e.kb, "_calendario", s, "plan.json"), "utf8"));
const rechaza = async (p: Promise<unknown>, texto: string): Promise<void> => {
  try {
    await p;
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (!m.includes(texto)) throw new Error(`mensaje sin «${texto}»: ${m}`);
    return;
  }
  throw new Error("no lanzó");
};

await checkAsync("programar: camino feliz (carpeta + manifiesto antes del commit, plan con la pieza nueva)", async () => {
  const e = entorno();
  const r = await programar({ video: e.video, ...ARGS }, e.deps);
  igual(e.orden, ["pull", "extraer", "commit:con-carpeta:2", "render"]);
  igual([r.programada, r.semana, r.id, r.dia, r.hora], [true, "2026-11-02", "jue-reel-hice-este-video-en-2-dias-sin-saber-animar", "2026-11-05", "19:00"]);
  const m = await leerManifiesto(r.carpeta);
  igual(m?.archivos, ["reel.mp4", "cover.jpg", "story.jpg"]);
  igual(m?.duracionMs, 30000);
  igual(r.carpeta, join(e.outRoot, "2026-11-02", r.id));
  const plan = planDe(e);
  igual(plan.piezas.map((p) => p.id), [r.id, "vie-reel-otra"]);
  PlanSchema.parse(plan);
  parseBorrador(readFileSync(join(e.kb, "_calendario", "2026-11-02", `${r.id}.json`), "utf8"));
  igual(r.render, { ok: true, salida: "ok" });
});

await checkAsync("programar: dryRun no escribe nada ni llama a commit/render", async () => {
  const e = entorno();
  const antes = readFileSync(join(e.kb, "_calendario", "2026-11-02", "plan.json"), "utf8");
  const r = await programar({ video: e.video, ...ARGS, dryRun: true }, e.deps);
  igual(r.programada, false);
  igual(existsSync(r.carpeta), false);
  igual(existsSync(join(e.outRoot, "2026-11-02")), false);
  igual(readFileSync(join(e.kb, "_calendario", "2026-11-02", "plan.json"), "utf8"), antes);
  igual(e.orden, ["pull"]);
});

await checkAsync("planVacio: pasa PlanSchema con experimento null y sin piezas", async () => {
  const p = PlanSchema.parse(planVacio("2026-11-09"));
  igual([p.semana, p.zona, p.piezas.length], ["2026-11-09", "America/Santiago", 0]);
  igual(p.experimento, { variable: null, motivo: "series-proyectos: semana sin planificador" });
});

await checkAsync("programar crea plan.json si la semana no lo tiene", async () => {
  const e = entorno();
  const r = await programar({ video: e.video, ...ARGS, cuando: "2026-11-12 10:00" }, e.deps);
  igual([r.programada, r.semana], [true, "2026-11-09"]);
  const plan = PlanSchema.parse(planDe(e, "2026-11-09"));
  igual(plan.piezas.length, 1);
  igual((plan.experimento as { variable: unknown }).variable, null);
  parseBorrador(readFileSync(join(e.kb, "_calendario", "2026-11-09", `${r.id}.json`), "utf8"));
});

await checkAsync("el segundo episodio se suma al plan creado por el primero", async () => {
  const e = entorno();
  const a = await programar({ video: e.video, ...ARGS, cuando: "2026-11-12 10:00", hook: "Episodio uno del caso" }, e.deps);
  const b = await programar({ video: e.video, ...ARGS, cuando: "2026-11-13 10:00", hook: "Episodio dos del caso" }, e.deps);
  igual(planDe(e, "2026-11-09").piezas.map((p) => p.id).sort(), [a.id, b.id].sort());
});

await checkAsync("dry-run sin plan no escribe nada", async () => {
  const e = entorno();
  const r = await programar({ video: e.video, ...ARGS, cuando: "2026-11-12 10:00", dryRun: true }, e.deps);
  igual(r.programada, false);
  igual(existsSync(join(e.kb, "_calendario", "2026-11-09", "plan.json")), false);
  igual(existsSync(join(e.kb, "_calendario", "2026-11-09")), false);
  igual(existsSync(join(e.outRoot, "2026-11-09")), false);
});

await checkAsync("plan.json existente que no parsea sigue fallando y no se sobrescribe", async () => {
  const e = entorno();
  const ruta = join(e.kb, "_calendario", "2026-11-02", "plan.json");
  writeFileSync(ruta, "{ roto");
  await rechaza(programar({ video: e.video, ...ARGS }, e.deps), "JSON");
  igual(readFileSync(ruta, "utf8"), "{ roto");
});

await checkAsync("si el commit falla con plan recién creado, no queda plan.json huérfano", async () => {
  const e = entorno({ commit: async () => { throw new Error("falló el commit"); }, deshacer: async () => "nada" });
  await rechaza(programar({ video: e.video, ...ARGS, cuando: "2026-11-12 10:00" }, e.deps), "falló el commit");
  igual(existsSync(join(e.kb, "_calendario", "2026-11-09", "plan.json")), false);
  igual(readdirSync(join(e.kb, "_calendario")).includes("2026-11-09"), false);
});

await checkAsync("programar: la semana sale del día resuelto («ahora» que cruza a lunes), no de hoy", async () => {
  // Domingo 23:50 en Chile → el hueco es lunes 00:30 de la semana siguiente.
  const cruza = new Date("2026-11-09T02:50:00Z");
  const sin = entorno({ semanas: ["2026-11-02"], ahora: cruza });
  // Sin plan en la semana destino: se crea ahí (2026-11-09), no en la semana de hoy.
  const rs = await programar({ video: sin.video, ...ARGS, cuando: "ahora" }, sin.deps);
  igual([rs.semana, rs.dia, rs.hora], ["2026-11-09", "2026-11-09", "00:30"]);
  igual(planDe(sin, "2026-11-09").piezas.length, 1);
  igual(planDe(sin, "2026-11-02").piezas.length, 1);
  const con = entorno({ semanas: ["2026-11-02", "2026-11-09"], ahora: cruza });
  const r = await programar({ video: con.video, ...ARGS, cuando: "ahora" }, con.deps);
  igual([r.semana, r.dia, r.hora], ["2026-11-09", "2026-11-09", "00:30"]);
  igual(planDe(con, "2026-11-09").piezas.length, 1);
  igual(planDe(con, "2026-11-02").piezas.length, 1);
});

await checkAsync("programar: id repetido falla antes de copiar nada y sin commit", async () => {
  const e = entorno();
  const r = await programar({ video: e.video, ...ARGS }, e.deps);
  // Mismo plan (ya con la pieza), pero sin carpeta final: solo el id repetido del plan debe frenar.
  const otro = entorno();
  writeFileSync(join(otro.kb, "_calendario", "2026-11-02", "plan.json"), readFileSync(join(e.kb, "_calendario", "2026-11-02", "plan.json")));
  await rechaza(programar({ video: otro.video, ...ARGS }, otro.deps), `id repetido: ${r.id}`);
  igual(existsSync(join(otro.outRoot, "2026-11-02")), false);
  igual(otro.orden, ["pull"]);
  // Correr dos veces lo mismo sobre el mismo entorno también lanza, sin tocar el plan.
  const antes = planDe(e);
  await rechaza(programar({ video: e.video, ...ARGS }, e.deps), "id repetido");
  igual(planDe(e), antes);
});

await checkAsync("programar: una pieza a 1 h da cercanas y se programa igual", async () => {
  const e = entorno();
  const r = await programar({ video: e.video, ...ARGS, cuando: "2026-11-06 11:00" }, e.deps);
  igual(r.cercanas, ["vie-reel-otra"]);
  igual(r.programada, true);
});

await checkAsync("programar: si commit lanza, se propaga y no hay render", async () => {
  const e = entorno({ commit: async () => { throw new Error("el plan no llegó a la base: ahead 1"); } });
  await rechaza(programar({ video: e.video, ...ARGS }, e.deps), "el plan no llegó a la base");
  igual(e.orden.includes("render"), false);
});

await checkAsync("programar: errores del video y del caption se juntan; avisos van al resultado", async () => {
  const mal = entorno({ info: { ...infoOk, ancho: 1920, alto: 1080 } });
  await rechaza(programar({ video: mal.video, ...ARGS, caption: "x".repeat(2300) }, mal.deps), "vertical");
  igual(existsSync(join(mal.outRoot, "2026-11-02")), false);
  const aviso = entorno({ info: { ...infoOk, duracionMs: 120000 } });
  const r = await programar({ video: aviso.video, ...ARGS }, aviso.deps);
  igual(r.avisos.length, 1);
});

await checkAsync("programar: hook sin letras ni números pide --id; con --id funciona", async () => {
  const e = entorno();
  await rechaza(programar({ video: e.video, ...ARGS, hook: "¡¡¡???" }, e.deps), "el hook necesita letras o números (o pasa --id)");
  const r = await programar({ video: e.video, ...ARGS, hook: "¡¡¡???", id: "jue-reel-manual" }, e.deps);
  igual(r.id, "jue-reel-manual");
});

await checkAsync("commitYVerificar: clon ahead de origin lanza «el plan no llegó a la base»", async () => {
  const llamadas: string[][] = [];
  await rechaza(
    commitYVerificar(["a.json"], "msg", {
      commitPaths: async () => "abc1234",
      git: async (args) => (llamadas.push(args), { code: 0, out: "1\n" }),
    }),
    "el plan no llegó a la base",
  );
  igual(llamadas[0], ["rev-list", "--count", "@{u}..HEAD"]);
});

await checkAsync("commitYVerificar: sin ahead pasa; commitPaths sin hash lanza", async () => {
  await commitYVerificar(["a.json"], "msg", { commitPaths: async () => "abc1234", git: async () => ({ code: 0, out: "0\n" }) });
  await rechaza(
    commitYVerificar(["a.json"], "msg", { commitPaths: async () => undefined, git: async () => ({ code: 0, out: "0\n" }) }),
    "el plan no llegó a la base",
  );
});

await checkAsync("programar: commit ahead → se revierte todo (reset, plan restaurado, sin carpeta ni borrador)", async () => {
  const e = entorno({ commit: async () => { throw new Error("el plan no llegó a la base: ## main...origin/main [ahead 1]"); } });
  const planAntes = readFileSync(join(e.kb, "_calendario", "2026-11-02", "plan.json"), "utf8");
  await rechaza(programar({ video: e.video, ...ARGS }, e.deps), "No quedó nada programado; puedes reintentar");
  igual(e.eventos, ["candado", "deshacer", "suelta"]);
  igual(readFileSync(join(e.kb, "_calendario", "2026-11-02", "plan.json"), "utf8"), planAntes);
  igual(readdirSync(join(e.kb, "_calendario", "2026-11-02")), ["plan.json"]);
  igual(readdirSync(join(e.outRoot, "2026-11-02")), []);
  // Y reintentar ya no da «id repetido».
  const r = await programar({ video: e.video, ...ARGS }, { ...e.deps, commit: async () => {} });
  igual(r.programada, true);
});

await checkAsync("programar: si el deshacer falla no se toca nada (carpeta, plan con la pieza y borrador siguen)", async () => {
  const e = entorno({
    commit: async () => { throw new Error("push roto"); },
    deshacer: async () => { throw new Error("hay commits locales ajenos"); },
  });
  const planAntes = readFileSync(join(e.kb, "_calendario", "2026-11-02", "plan.json"), "utf8");
  let m = "";
  try {
    await programar({ video: e.video, ...ARGS }, e.deps);
  } catch (x) {
    m = (x as Error).message;
  }
  for (const t of ["No pude deshacer", "commit local ahead", "intactos", "reset --keep @{u}"]) if (!m.includes(t)) throw new Error(`sin «${t}»: ${m}`);
  if (m.includes("No quedó nada programado")) throw new Error(m);
  const plan = planDe(e);
  const nueva = plan.piezas.find((p) => p.id !== "vie-reel-otra");
  if (!nueva) throw new Error("el plan perdió la pieza");
  if (readFileSync(join(e.kb, "_calendario", "2026-11-02", "plan.json"), "utf8") === planAntes) throw new Error("plan.json fue restaurado");
  if (!(await leerManifiesto(join(e.outRoot, "2026-11-02", nueva.id)))) throw new Error("la carpeta final no está intacta");
  igual(existsSync(join(e.kb, "_calendario", "2026-11-02", `${nueva.id}.json`)), true);
});

await checkAsync("programar: commit ya subido (verificación falló) → no se deshace nada y sigue con el render", async () => {
  const e = entorno({
    commit: async () => { throw new Error("no pude verificar con git status"); },
    deshacer: async () => "subido",
  });
  const r = await programar({ video: e.video, ...ARGS }, e.deps);
  igual(r.programada, true);
  igual(r.avisos.length, 1);
  igual(e.eventos, ["candado", "suelta", "render"].flatMap((x) => (x === "suelta" ? ["deshacer", x] : [x])));
  igual(planDe(e).piezas.length, 2);
  igual((await leerManifiesto(r.carpeta))?.archivos.length, 3);
});

await checkAsync("programar: candado tomado durante el trabajo y soltado antes del render; ocupado lanza; dry-run no lo toma", async () => {
  const e = entorno();
  await programar({ video: e.video, ...ARGS }, e.deps);
  igual(e.eventos, ["candado", "suelta", "render"]);
  const ocupado = entorno({ candadoOcupado: true });
  await rechaza(programar({ video: ocupado.video, ...ARGS }, ocupado.deps), "candado");
  igual(ocupado.orden, []);
  const dry = entorno();
  await programar({ video: dry.video, ...ARGS, dryRun: true }, dry.deps);
  igual(dry.eventos, []);
});

await checkAsync("deshacerCommit: revierte, no hace nada o detecta «subido» según el estado", async () => {
  const llamadas: string[][] = [];
  const git = (o: { asunto?: string; head?: string; up?: string; ahead?: string; falla?: string }) => async (args: string[]) => {
    llamadas.push(args);
    if (o.falla && args[0] === o.falla) return { code: 128, out: "fatal" };
    if (args[0] === "log" && args[1] === "-1") return { code: 0, out: `${o.asunto ?? ""}\n` };
    if (args[0] === "rev-parse") return { code: 0, out: `${args[1] === "HEAD" ? (o.head ?? "h1") : (o.up ?? "u1")}\n` };
    if (args[0] === "log") return { code: 0, out: o.ahead ?? "" };
    return { code: 0, out: "" };
  };
  igual(await deshacerCommit("mi msg", git({ asunto: "mi msg", ahead: "mi msg\n" })), "revertido");
  igual(llamadas.at(-1), ["reset", "--keep", "@{u}"]);
  llamadas.length = 0;
  igual(await deshacerCommit("mi msg", git({ asunto: "otro", ahead: "" })), "nada");
  igual(llamadas.some((a) => a[0] === "reset"), false);
  // Ya subido: HEAD es nuestro y es igual a @{u}.
  llamadas.length = 0;
  igual(await deshacerCommit("mi msg", git({ asunto: "mi msg", head: "x", up: "x" })), "subido");
  igual(llamadas.some((a) => a[0] === "reset"), false);
  await rechaza(deshacerCommit("mi msg", git({ asunto: "otro", ahead: "otro\nmi msg\n" })), "no son solo el nuestro");
  // Sin poder leer el estado: lanza (el llamador no borra nada).
  await rechaza(deshacerCommit("mi msg", git({ falla: "rev-parse" })), "no pude leer el estado");
});

await checkAsync("cli: sin argumentos sale ≠ 0 con mensaje de uso (detecta un cli.ts vacío)", async () => {
  const r = await new Promise<{ code: number; err: string; out: string }>((res) => {
    execFile("npx", ["tsx", "src/publicar/cli.ts"], { env: { ...process.env, KB_GIT: "0" } }, (e, out, err) => {
      res({ code: e ? ((e as { code?: number }).code ?? 1) : 0, err, out });
    });
  });
  if (r.code === 0) throw new Error("salió 0");
  if (!r.err.includes("uso: publicar revisar")) throw new Error(`sin mensaje de uso: ${r.err}`);
  igual(r.out, "");
});

// ---------- arreglos de la revisión final ----------
check("resolverCuando: fecha explícita a menos de 15 min lanza; a 15 min exactos pasa (I2)", () => {
  // 14:20 Chile: 14:30 queda a 10 min; 15:00 queda a 40 min.
  lanza(() => resolverCuando("2026-11-03 14:30", AHORA), 'queda a menos de 15 min; usa "ahora" o una hora posterior');
  igual(resolverCuando("2026-11-03 15:00", AHORA), { dia: "2026-11-03", hora: "15:00" });
  // 14:15 Chile: 14:30 queda justo a 15 min.
  igual(resolverCuando("2026-11-03 14:30", new Date("2026-11-03T17:15:00Z")), { dia: "2026-11-03", hora: "14:30" });
  lanza(() => resolverCuando("2026-11-03 14:30", new Date("2026-11-03T17:16:00Z")), "menos de 15 min");
});

check("exigirDirRender: solo el dir de Carrusel-render (también por symlink); el escape lo salta (I1)", () => {
  const base = mkdtempSync(join(tmpdir(), "publicar-dir-"));
  const render = join(base, "render");
  const otro = join(base, "otro");
  mkdirSync(render);
  mkdirSync(otro);
  symlinkSync(render, join(base, "enlace"));
  exigirDirRender(render, render, false);
  exigirDirRender(join(base, "enlace"), render, false);
  lanza(() => exigirDirRender(otro, render, false), "publicar solo corre desde");
  exigirDirRender(otro, render, true);
});

await checkAsync("cli: fuera de Carrusel-render rechaza antes de tocar la base (I1)", async () => {
  const render = mkdtempSync(join(tmpdir(), "publicar-render-"));
  const r = await new Promise<{ code: number; err: string; out: string }>((res) => {
    execFile("npx", ["tsx", "src/publicar/cli.ts", "revisar", "test/publicar.ts"], { env: { ...process.env, CARRUSEL_RENDER_DIR: render, PUBLICAR_CUALQUIER_DIR: "" } }, (e, out, err) => {
      res({ code: e ? ((e as { code?: number }).code ?? 1) : 0, err, out });
    });
  });
  if (r.code === 0) throw new Error("salió 0");
  if (!r.err.includes("publicar solo corre desde")) throw new Error(`sin el rechazo: ${r.err}`);
  igual(r.out, "");
});

check("subidaDe: solo «renderizado» cuenta como subida (I3)", () => {
  igual(subidaDe({ a: { estado: "renderizado" } }, "a"), true);
  igual(subidaDe({ a: { estado: "fallido" } }, "a"), false);
  igual(subidaDe({ b: { estado: "renderizado" } }, "a"), false);
  igual(subidaDe(undefined, "a"), false);
});

await checkAsync("programar: subida sale de render.json tras el render (true / false / sin archivo) (I3)", async () => {
  const id = "jue-reel-hice-este-video-en-2-dias-sin-saber-animar";
  const e1 = entorno({ render: { [id]: { estado: "renderizado" } } });
  igual((await programar({ video: e1.video, ...ARGS }, e1.deps)).subida, true);
  const e2 = entorno({ render: { [id]: { estado: "fallido" } } });
  igual((await programar({ video: e2.video, ...ARGS }, e2.deps)).subida, false);
  const e3 = entorno();
  igual((await programar({ video: e3.video, ...ARGS }, e3.deps)).subida, false);
  const dry = entorno({ render: { [id]: { estado: "renderizado" } } });
  igual((await programar({ video: dry.video, ...ARGS, dryRun: true }, dry.deps)).subida, undefined);
});

await checkAsync("commitYVerificar: sin upstream (rev-list falla) o salida rara lanza (M1)", async () => {
  await rechaza(
    commitYVerificar(["a.json"], "msg", { commitPaths: async () => "abc", git: async () => ({ code: 128, out: "fatal: no upstream configured" }) }),
    "no pude verificar contra el upstream",
  );
  await rechaza(
    commitYVerificar(["a.json"], "msg", { commitPaths: async () => "abc", git: async () => ({ code: 0, out: "## main\n" }) }),
    "respuesta inesperada",
  );
  await rechaza(
    commitYVerificar(["a.json"], "msg", { commitPaths: async () => "abc", git: async () => ({ code: 0, out: "2\n" }) }),
    "2 commit(s) sin subir",
  );
});

await checkAsync("programar: commit falla sin crear nada («nada») → se desindexan plan y borrador (M3)", async () => {
  const e = entorno({ commit: async () => { throw new Error("git commit falló"); }, deshacer: async () => "nada" });
  await rechaza(programar({ video: e.video, ...ARGS }, e.deps), "No quedó nada programado");
  igual(e.eventos, ["candado", "deshacer", "desindexar:2", "suelta"]);
  // Si el commit sí revirtió (reset --keep), no hace falta desindexar.
  const r = entorno({ commit: async () => { throw new Error("push roto"); }, deshacer: async () => "revertido" });
  await rechaza(programar({ video: r.video, ...ARGS }, r.deps), "No quedó nada programado");
  igual(r.eventos.some((x) => x.startsWith("desindexar")), false);
});

await checkAsync("programar: «No pude deshacer» advierte que el render horario la subirá (M4)", async () => {
  const e = entorno({ commit: async () => { throw new Error("push roto"); }, deshacer: async () => { throw new Error("ajenos"); } });
  await rechaza(programar({ video: e.video, ...ARGS }, e.deps), "Si no haces nada, el render horario la subirá y se publicará");
});

await checkAsync("programar: episodio de /caso sin «voz generada con IA» en el caption falla antes de escribir nada", async () => {
  const e = entorno();
  const ep = join(e.outRoot, "..", "proyecto", "caso", "salida", "ep-02", "reel.mp4");
  mkdirSync(join(ep, ".."), { recursive: true });
  writeFileSync(ep, "video de mentira");
  const planAntes = readFileSync(join(e.kb, "_calendario", "2026-11-02", "plan.json"), "utf8");
  await rechaza(programar({ video: ep, ...ARGS }, e.deps), "voz generada con IA");
  igual(e.orden, []);
  igual(e.eventos, []);
  igual(readdirSync(e.outRoot), []);
  igual(readFileSync(join(e.kb, "_calendario", "2026-11-02", "plan.json"), "utf8"), planAntes);
  // También en simulacro.
  await rechaza(programar({ video: ep, ...ARGS, dryRun: true }, e.deps), "voz generada con IA");
  // Con el aviso pero sin origen.json (no salió de generar-episodio con la temporada aprobada), tampoco:
  // desde la revisión de la PR #85 un reel viejo o ajeno en salida/ep-NN no se programa.
  await rechaza(programar({ video: ep, ...ARGS, caption: "Episodio 2 de la serie. Esta pieza usa voz generada con IA." }, e.deps), "origen.json");
  igual(e.orden, []);
  igual(readdirSync(e.outRoot), []);
});

check("problemasCaption: rechaza enlaces, correos y rutas (solo el tipo, nunca el valor)", () => {
  const p = problemasCaption("Mira el anterior en https://www.instagram.com/reel/ABC123 #ia");
  igual(p.length, 1);
  if (!p[0].includes("enlace") || p[0].includes("ABC123")) throw new Error(p[0]);
  igual(problemasCaption("Escríbeme a alguien@ejemplo.cl").length, 1);
  igual(problemasCaption("Episodio 1 de 4. Los anteriores están en el perfil. La narración usa voz generada con IA. @ia.punto.es #ia #claude"), []);
});

check("problemasEpisodio: solo los reels caso/salida/ep-NN/reel.mp4 exigen el aviso de voz", () => {
  igual(problemasEpisodio("/p/caso/salida/ep-01/reel.mp4", "Hola").length, 1);
  igual(problemasEpisodio("/p/caso/salida/ep-01/reel.mp4", "Usa voz generada con IA."), []);
  igual(problemasEpisodio("/p/caso/salida/reel.mp4", "Hola"), []);
  igual(problemasEpisodio("/p/otro/salida/ep-01/reel.mp4", "Hola"), []);
  igual(problemasEpisodio("/p/caso/salida/ep-1/reel.mp4", "Hola"), []);
  igual(problemasEpisodio("/p/video.mp4", "Hola"), []);
});

await checkAsync("programar: «No pude deshacer todo» con plan creado en esta corrida pide rm, no git checkout", async () => {
  // Semana sin plan (el plan lo crea esta corrida) y el índice de git no se puede limpiar.
  const e = entorno({ semanas: [], commit: async () => { throw new Error("git commit falló"); }, deshacer: async () => "nada" });
  e.deps.desindexar = async () => { throw new Error("index.lock"); };
  let msg = "";
  try { await programar({ video: e.video, ...ARGS }, e.deps); } catch (x) { msg = (x as Error).message; }
  if (!msg.includes("No pude deshacer todo")) throw new Error(`otro error: ${msg}`);
  if (!msg.includes("rm _calendario/2026-11-02/plan.json")) throw new Error(`sin rm del plan: ${msg}`);
  if (msg.includes("git checkout --")) throw new Error(`pide git checkout de un plan que no está en git: ${msg}`);
  // Con plan previo sigue siendo git checkout.
  const p = entorno({ commit: async () => { throw new Error("git commit falló"); }, deshacer: async () => "nada" });
  p.deps.desindexar = async () => { throw new Error("index.lock"); };
  msg = "";
  try { await programar({ video: p.video, ...ARGS }, p.deps); } catch (x) { msg = (x as Error).message; }
  if (!msg.includes("git checkout -- _calendario/2026-11-02/plan.json")) throw new Error(`sin git checkout: ${msg}`);
});

check("problemasCaption: vacío o con el nombre de Felipe da error (M5)", () => {
  igual(problemasCaption("").length, 1);
  igual(problemasCaption("  \n ").length, 1);
  igual(problemasCaption("Hola, soy Felipe #ia").length, 1);
  igual(problemasCaption("por FELIPE").length, 1);
  igual(problemasCaption("Felipe Vásquez").length, 1);
  igual(problemasCaption("Vasquez enseña").length, 1);
  igual(problemasCaption("Sigue la serie. @ia.punto.es #ia"), []);
  igual(problemasCaption("Los felipes del barrio"), []);
});

await checkAsync("inspeccionarVideo: duración no finita (N/A) lanza un error claro (M6)", async () => {
  const bin = mkdtempSync(join(tmpdir(), "publicar-ffprobe-"));
  const falso = join(bin, "ffprobe");
  writeFileSync(
    falso,
    `#!/bin/sh\necho '{"streams":[{"codec_type":"video","codec_name":"h264","width":1080,"height":1920}],"format":{"duration":"N/A"}}'\n`,
    { mode: 0o755 },
  );
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    await rechaza(inspeccionarVideo("/x/video.mp4"), "no pude leer la duración");
  } finally {
    process.env.PATH = path;
  }
});

await done();
