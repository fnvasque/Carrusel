import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { check, checkAsync, done } from "./_check.ts";
import { numerosCaso } from "../src/caso/numeros.ts";
import { hallazgosSensibles, taparSensible } from "../src/caso/filtro.ts";
import { carpetaCaso, dentroDeCaso } from "../src/caso/carpeta.ts";
import { aprobar, estadoAprobacion, hashHistoria } from "../src/caso/aprobacion.ts";
import { historiaAHtml } from "../src/caso/pdf.ts";
import { trozarSesion } from "../src/caso/trozos.ts";
import { filtroAncho, filtroMusica, filtroSonidoClips, generarCaso, parsearTramos, puertaGenerar, puertaGenerarDe, quitarCtaAgregado, tramosSonidoClips } from "../src/caso/generar.ts";
import { carpetasDeSesiones, codificarRuta, lineaCarpetas, listarSesiones, type SesionResumen } from "../src/caso/sesiones.ts";
import { borradorASpec, parseBorrador } from "../src/calendario/draft.ts";
import { Clip, Cta } from "../src/templates/index.ts";
import { aprobarTemporada, estadoTemporada, hashTemporada, motivosTemporada } from "../src/caso/temporada.ts";
import { escribirOrigen, problemasOrigenEpisodio } from "../src/caso/origen.ts";
import { COLA_UMBRAL_DB, colaCortada, filtroEmpalme, pausasDe, revisarCola } from "../src/caso/cola-voz.ts";
import { hashNarracion, puertaEpisodio, registrarVoz, rutaVoz, vozPendiente } from "../src/caso/episodio.ts";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "fixtures/caso/projects");
const PROYECTO = "/tmp/Mi Proyecto 1";

check("codificarRuta reemplaza todo lo no alfanumérico por guion", () => {
  const r = codificarRuta("/Users/x/Documents/Mis_Proyectos/Proyecto Uno 1");
  if (r !== "-Users-x-Documents-Mis-Proyectos-Proyecto-Uno-1") throw new Error(r);
});

check("carpetasDeSesiones incluye la exacta y los worktrees, no hermanas", () => {
  const c = carpetasDeSesiones(PROYECTO, FIX);
  if (c.length !== 2) throw new Error(`largo ${c.length}`);
  if (c.some((x) => x.endsWith("-otro"))) throw new Error("incluye -otro");
});

check("carpetasDeSesiones lanza si no hay conversaciones", () => {
  try {
    carpetasDeSesiones("/tmp/No Existe", FIX);
  } catch (e) {
    if (!(e instanceof Error) || !e.message.includes("No encontré conversaciones")) throw e;
    return;
  }
  throw new Error("no lanzó");
});

await checkAsync("listarSesiones resume las 3 sesiones del proyecto", async () => {
  const s = await listarSesiones(PROYECTO, { projectsDir: FIX });
  if (s.length !== 3) throw new Error(`sesiones ${s.length}`);
  if (s.map((x) => x.id).join() !== "aaaa1111,cccc3333,bbbb2222") throw new Error("orden " + s.map((x) => x.id));
  const a = s[0]!;
  if (a.mensajesUsuario.join("|") !== "Quiero armar un reporte de ventas|Ahora agrega un gráfico")
    throw new Error("mensajes " + JSON.stringify(a.mensajesUsuario));
  if (a.subagentes !== 1) throw new Error("subagentes " + a.subagentes);
  if (a.inicio !== "2026-10-30T11:57:00.000Z" || a.fin !== "2026-10-30T12:25:00.000Z") throw new Error("fechas");
  if (a.archivosTocados.length !== 2) throw new Error("archivos " + a.archivosTocados);
  if (a.herramientas.Write !== 1 || a.herramientas.Agent !== 1) throw new Error("herramientas");
  if (a.modelos.length !== 2) throw new Error("modelos");
  const t = a.tokens;
  if (t.entrada !== 13 || t.salida !== 25 || t.cacheLeida !== 107 || t.cacheCreada !== 14) throw new Error(JSON.stringify(t));
  if (s[1]!.subagentes !== 1) throw new Error("subagente de la rama");
});

await checkAsync("trozarSesion corta entre mensajes, sin salidas de herramientas", async () => {
  const archivo = join(FIX, "-tmp-Mi-Proyecto-1/aaaa1111.jsonl");
  const trozos: string[] = [];
  for await (const t of trozarSesion(archivo, 150)) trozos.push(t);
  if (trozos.length < 2) throw new Error(`trozos ${trozos.length}`);
  const todo = trozos.join("\n");
  if (todo.includes("SALIDA_SECRETA_DE_HERRAMIENTA")) throw new Error("incluye tool_result");
  for (const m of ["Quiero armar un reporte de ventas", "Ahora agrega un gráfico"])
    if (!todo.includes(m)) throw new Error("falta " + m);
  if (!todo.includes("· herramienta: Write /tmp/Mi Proyecto 1/reporte.md")) throw new Error("falta herramienta");
  if (!todo.includes("## Usuario") || !todo.includes("## Claude")) throw new Error("faltan encabezados");
});

// Mensajes de usuario como arreglo de bloques (prompts con capturas): cuentan si no traen tool_result.
const MENSAJES_BBBB = ["Revisemos los números de noviembre", "Ahora ordénalo por región", "[imagen adjunta]\nMira esta captura del gráfico"];

await checkAsync("resumirSesion cuenta mensajes de usuario en bloques (texto e imagen), no tool_result", async () => {
  const s = await listarSesiones(PROYECTO, { projectsDir: FIX });
  const b = s.find((x) => x.id === "bbbb2222")!;
  if (JSON.stringify(b.mensajesUsuario) !== JSON.stringify(MENSAJES_BBBB)) throw new Error("mensajes " + JSON.stringify(b.mensajesUsuario));
  const todo = b.mensajesUsuario.join("\n");
  for (const fuera of ["SALIDA_EN_ARREGLO", "TEXTO_JUNTO_A_TOOL_RESULT", "RECORDATORIO_INTERNO", "iVBORw0KGgo"])
    if (todo.includes(fuera)) throw new Error("incluye " + fuera);
});

await checkAsync("trozarSesion incluye mensajes de usuario en bloques, no tool_result ni imágenes crudas", async () => {
  const trozos: string[] = [];
  for await (const t of trozarSesion(join(FIX, "-tmp-Mi-Proyecto-1/bbbb2222.jsonl"))) trozos.push(t);
  const todo = trozos.join("\n");
  for (const m of MENSAJES_BBBB) if (!todo.includes(`## Usuario\n${m}\n`)) throw new Error("falta " + JSON.stringify(m));
  for (const fuera of ["SALIDA_EN_ARREGLO", "TEXTO_JUNTO_A_TOOL_RESULT", "RECORDATORIO_INTERNO", "iVBORw0KGgo"])
    if (todo.includes(fuera)) throw new Error("incluye " + fuera);
});

await checkAsync("numerosCaso cuenta versiones, renders y líneas de código", async () => {
  const dir = mkdtempSync(join(tmpdir(), "caso-num-"));
  try {
    for (const d of ["out", "app", "node_modules"]) mkdirSync(join(dir, d));
    for (const f of ["letra.md", "letra_v2.md", "guion_v1.md", "out/a.mp4", "node_modules/y.js"])
      writeFileSync(join(dir, f), "x\ny\n");
    writeFileSync(join(dir, "app/x.ts"), "a\nb\nc\n");
    const sesiones = await listarSesiones(PROYECTO, { projectsDir: FIX });
    const n = numerosCaso(dir, sesiones);
    if (JSON.stringify(n.versiones) !== '{"letra":2}') throw new Error("versiones " + JSON.stringify(n.versiones));
    if (n.renders !== 1) throw new Error("renders " + n.renders);
    if (n.lineasCodigo !== 3 || n.archivosCodigo !== 1) throw new Error(`código ${n.lineasCodigo}/${n.archivosCodigo}`);
    if (n.sesiones !== 3 || n.subagentes !== 2) throw new Error("sesiones/subagentes");
    if (n.dias !== 3 || numerosCaso(dir, [sesiones[0]!]).dias !== 1 || n.inicio !== sesiones[0]!.inicio) throw new Error("fechas " + n.dias);
    if (n.tokensTotales < n.tokensSalida || n.tokensSalida <= 0) throw new Error("tokens");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const CASOS_FILTRO: Array<[string, string, string, string]> = [
  // [descripción, entrada, tipo esperado, texto que debe quedar fuera]
  ["clave sk-", "mi clave sk-abcdefghijklmnop1234 va aquí", "clave", "sk-abcdefghijklmnop1234"],
  ["clave ghp_", "ghp_abcdefghijklmnopqrstu1234", "clave", "ghp_abcdefghijklmnopqrstu1234"],
  ["clave github_pat", "github_pat_11ABCDEF0abc", "clave", "11ABCDEF0abc"],
  ["clave AKIA", "AKIAABCDEFGHIJKLMNOP", "clave", "AKIAABCDEFGHIJKLMNOP"],
  ["clave slack", "xoxb-1234-abcd-efgh", "clave", "xoxb-1234"],
  ["clave JWT", "eyJhbGciOi.eyJzdWIiOiIx.firma_abc", "clave", "eyJhbGciOi"],
  ["clave api_key=", "api_key=hunter2supersecreto", "clave", "hunter2supersecreto"],
  ["correo", "escríbeme a felipe.v@ejemplo.cl hoy", "correo", "felipe.v@ejemplo.cl"],
  ["teléfono con prefijo", "llama al +56 9 1234 5678 ya", "telefono", "1234 5678"],
  ["teléfono pegado", "mi cel 912345678.", "telefono", "912345678"],
  ["RUT sin puntos", "rut 12345678-9 ok", "rut", "12345678-9"],
  ["RUT con puntos y K", "rut 12.345.678-K ok", "rut", "12.345.678-K"],
  ["ruta Users", "abrí /Users/felipevasquez/Documents/Proyectos/x y listo", "ruta", "felipevasquez"],
  ["ruta home Linux", "en /home/ana/proyecto/datos", "ruta", "/home/ana"],
  ["ruta ~", "ver ~/Documents/secreto", "ruta", "~/Documents"],
  ["ruta Windows", "en C:\\Users\\ana\\x", "ruta", "ana"],
  ["archivo", "revisé analisis_video.md antes", "archivo", "analisis_video"],
  ["enlace con token en query", "ver https://api.ejemplo.cl/v1?token=abc123 ahora", "enlace", "abc123"],
];

for (const [desc, entrada, tipo, fuera] of CASOS_FILTRO) {
  check(`filtro tapa ${desc}`, () => {
    const r = taparSensible(entrada, { home: "/Users/felipevasquez" });
    if (!r.tapados.some((x) => x.tipo === tipo)) throw new Error(`sin tipo ${tipo}: ${JSON.stringify(r)}`);
    if (r.texto.includes(fuera)) throw new Error("queda: " + r.texto);
    const otra = hallazgosSensibles(r.texto);
    if (otra.length) throw new Error("no idempotente: " + JSON.stringify(otra) + " en " + r.texto);
  });
}

check("filtro: tokens de reemplazo concretos", () => {
  const t = (s: string) => taparSensible(s).texto;
  if (t("12345678-9") !== "[rut]") throw new Error(t("12345678-9"));
  if (t("12.345.678-K") !== "[rut]") throw new Error(t("12.345.678-K"));
  if (t("/Users/felipevasquez/Documents/Proyectos/x") !== "[ruta]") throw new Error(t("/Users/felipevasquez/Documents/Proyectos/x"));
  if (t("analisis_video.md") !== "[archivo]") throw new Error(t("analisis_video.md"));
  if (t("https://api.ejemplo.cl/v1?token=abc123") !== "[enlace]") throw new Error(t("https://api.ejemplo.cl/v1?token=abc123"));
  if (t("+56 9 1234 5678") !== "[teléfono]") throw new Error(t("+56 9 1234 5678"));
  // Tokens de Supabase (de cuenta y claves de proyecto nuevas), pegados sueltos en el chat.
  const sbp = "sbp_" + "0123456789abcdef".repeat(2) + "01234567";
  if (t(`token de supabase: ${sbp}`) !== "token de supabase: [clave]") throw new Error(t(sbp));
  if (t("sb_secret_" + "AbCdEf0123456789xyz") !== "[clave]") throw new Error(t("sb_secret_AbCdEf0123456789xyz"));
});

check("filtro: dominio público queda solo como dominio", () => {
  const r = taparSensible("la canción: https://suno.com/s/oIoxXq2c?x=1 listo");
  if (r.texto !== "la canción: suno.com listo") throw new Error(r.texto);
  if (hallazgosSensibles(r.texto).length) throw new Error("no idempotente");
});

check("filtro: usa ctx.home para rutas", () => {
  const r = taparSensible("guardé en /Volumes/Disco/Mias/x.dat y en /srv/extra/y", { home: "/srv/extra" });
  if (r.texto.includes("/srv/extra")) throw new Error(r.texto);
  if (r.texto.includes("Disco") || r.texto.includes("Mias")) throw new Error("queda carpeta: " + r.texto);
});

check("filtro: texto limpio sale idéntico", () => {
  const t = "usé Claude y Blender";
  const r = taparSensible(t);
  if (r.texto !== t || r.tapados.length) throw new Error(JSON.stringify(r));
});

check("filtro: números normales de prosa no se confunden con RUT ni teléfono", () => {
  const t =
    "En 2026 usé Opus 5.5 a las 3 a.m., pagué $30 por la versión 1.2.3 y escribí 6.176 líneas, " +
    "con un tope de 1.048.576 filas el 01-11-2026; salieron 12 de 40 (30 %), 9 de 10 y 120.000 pesos.";
  const r = taparSensible(t);
  if (r.texto !== t || r.tapados.length) throw new Error(JSON.stringify(r.tapados));
  if (hallazgosSensibles(t).length) throw new Error("hallazgos en texto limpio");
});

check("filtro: imágenes propias ![](imagenes/x) no se tocan, otras sí", () => {
  const img = "![foto](imagenes/cuadro_1.png)";
  const r = taparSensible(img);
  if (r.tapados.length || r.texto !== img) throw new Error(JSON.stringify(r));
  if (hallazgosSensibles(img).length) throw new Error("hallazgos en imagen propia");
  const mala = taparSensible("![](/Users/felipevasquez/x.png) y ![](../x.png)", { home: "/Users/felipevasquez" });
  if (mala.texto.includes("felipevasquez") || mala.texto.includes("x.png")) throw new Error(mala.texto);
  const trampa = taparSensible("![a](imagenes/../secreto.png)");
  if (trampa.texto.includes("secreto")) throw new Error(trampa.texto);
});

check("filtro: rutas con espacios no dejan nombres de carpeta", () => {
  const home = "/Users/felipevasquez";
  const casos: Array<[string, string[]]> = [
    ["/Users/felipevasquez/Documents/Clientes/Banco Andino SpA/informe final.pdf", ["Andino", "Banco", "informe"]],
    ["cd ~/Documents/Proyecto Minera Escondida/datos", ["Minera", "Escondida"]],
    ["/Users/x/Documents/Mis_Proyectos/Proyecto Uno 1/Video/out/a.mp4", ["Proyecto", "Video", "a.mp4"]],
    ["C:\\Users\\Ana Perez\\Clientes\\x", ["Perez", "Clientes"]],
    ['abrí "/Users/x/Mis Clientes/Banco Andino/nota" y listo', ["Banco", "Clientes", "nota"]],
    ["en '/Volumes/Disco Externo/Obra Norte/v1' ok", ["Disco", "Obra", "Norte"]],
  ];
  for (const [entrada, prohibidos] of casos) {
    const r = taparSensible(entrada, { home });
    for (const x of prohibidos) if (r.texto.includes(x)) throw new Error(`queda ${x}: ${r.texto}`);
    if (!r.tapados.some((z) => z.tipo === "ruta")) throw new Error("sin ruta: " + r.texto);
    if (hallazgosSensibles(r.texto, { home }).length) throw new Error("no idempotente: " + r.texto);
  }
  if (taparSensible('abrí "/Users/x/Mis Clientes/Banco Andino/nota" y listo', { home }).texto !== "abrí [ruta] y listo")
    throw new Error("comillas");
});

check("filtro: herramientas públicas .js se nombran", () => {
  const t = "usé three.js y Node.js con Next.js, d3.js y React.js";
  const r = taparSensible(t);
  if (r.texto !== t || r.tapados.length) throw new Error(r.texto);
  if (taparSensible("abrí main.js").texto !== "abrí [archivo]") throw new Error("main.js");
});

check("filtro: otras rutas absolutas", () => {
  for (const e of ["/private/tmp/claude-501/x/y.txt", "/var/folders/ab/cd/T/z", "/opt/app/conf", "/srv/datos/c", "/Volumes/Disco/Mias/x"]) {
    const r = taparSensible(e);
    if (r.texto !== "[ruta]") throw new Error(`${e} -> ${r.texto}`);
  }
  const prosa = "usé y/o, 1/2 y and/or también";
  if (taparSensible(prosa).texto !== prosa) throw new Error("prosa con barras");
});

check("filtro: extensiones ampliadas", () => {
  for (const f of ["a.docx", "b.xlsx", "c.pptx", "d.txt", "e.jpeg", "f.mov", "g.html", "h.css", "i.yaml", "j.yml", "k.key", "l.numbers", "m.pages", "n.gif", "o.webp", "p.wav", "q.mp3", "r.zip", "s.ipynb", "t.tsv", "u.log"]) {
    const r = taparSensible("ver " + f);
    if (r.texto !== "ver [archivo]") throw new Error(f + " -> " + r.texto);
  }
});

check("filtro: teléfonos con paréntesis y guion", () => {
  for (const e of ["(+56) 9 1234-5678", "9 1234-5678", "+56 9 1234 5678", "56912345678"]) {
    const r = taparSensible("llama al " + e + " hoy");
    if (r.texto !== "llama al [teléfono] hoy") throw new Error(`${e} -> ${r.texto}`);
  }
});

check("filtro: Bearer, Google y clave entre comillas", () => {
  const casos = ["Authorization: Bearer abcdef1234567890xyz", "AIza" + "a".repeat(35), 'password = "mi clave larga"', "token: 'abc def'"];
  for (const e of casos) {
    const r = taparSensible(e);
    if (r.texto.includes("abc") || r.texto.includes("clave larga") || r.texto.includes("aaaa")) throw new Error(e + " -> " + r.texto);
    if (hallazgosSensibles(r.texto).length) throw new Error("no idempotente " + r.texto);
  }
});

check("filtro: dominios sin esquema", () => {
  const r = taparSensible("mira www.cliente.cl y github.com/acme/repo, también suno.com/s/abc y claude.ai");
  if (r.texto !== "mira [enlace] y [enlace], también suno.com y claude.ai") throw new Error(r.texto);
  if (hallazgosSensibles(r.texto).length) throw new Error("no idempotente");
  const limpio = "usé three.js, main.py y v1.2.3 en e.g. la nube.";
  if (taparSensible(limpio).texto !== "usé three.js, [archivo] y v1.2.3 en e.g. la nube.") throw new Error(taparSensible(limpio).texto);
});

check("filtro: hallazgosSensibles acepta ctx y NUL no rompe", () => {
  if (!hallazgosSensibles("en /srv/extra/y", { home: "/srv/extra" }).length) throw new Error("ctx");
  const r = taparSensible("a\u00000\u0000b \u0000");
  if (r.texto.includes("undefined") || r.texto.includes("\u0000")) throw new Error(JSON.stringify(r.texto));
});

check("filtro: rutas con espacios sin extensión y prosa que sigue", () => {
  const home = "/Users/felipevasquez";
  const f = (e: string) => taparSensible(e, { home }).texto;
  const fugas: Array<[string, string[]]> = [
    ["~/Documents/Banco Andino SpA", ["Andino", "SpA"]],
    ["C:\\Users\\Ana Perez\\Clientes\\Banco Andino SpA", ["Andino", "SpA", "Perez"]],
    ["abrí ~/Clientes/Minera Escondida y vi", ["Escondida", "Minera"]],
    ["/Users/felipevasquez/Documents/Clientes/Banco Andino SpA/informe final", ["Andino", "SpA"]],
  ];
  for (const [e, no] of fugas) {
    const r = f(e);
    for (const x of no) if (r.includes(x)) throw new Error(`queda ${x}: ${r}`);
    if (hallazgosSensibles(r, { home }).length) throw new Error("no idempotente: " + r);
  }
  const igual: Array<[string, string]> = [
    ["~/Documents/Banco Andino SpA", "[ruta]"],
    ["abrí ~/Clientes/Minera Escondida y vi", "abrí [ruta] y vi"],
    ["cd ~/a/b y luego abrí la carpeta 1/2 del proyecto", "cd [ruta] y luego abrí la carpeta 1/2 del proyecto"],
    ["Guardé en ~/Proyectos/video y después probé con y/o sin música", "Guardé en [ruta] y después probé con y/o sin música"],
    ["lo dejé en /Users/felipevasquez/x. Después usé la versión 2/3 del guion", "lo dejé en [ruta]. Después usé la versión 2/3 del guion"],
    ["Edité /opt/app/conf y luego el 50/50 de mezcla", "Edité [ruta] y luego el 50/50 de mezcla"],
  ];
  for (const [e, esperado] of igual) if (f(e) !== esperado) throw new Error(`${e} -> ${f(e)}`);
  const cd = f("cd /Users/felipevasquez/Documents/Claude/Carrusel && npm test luego vi que fallaba en la carpeta test/caso");
  if (!cd.startsWith("cd [ruta] && npm test luego vi que fallaba en la carpeta")) throw new Error(cd);
  if (f("AIza" + "a".repeat(40)) !== "[clave]") throw new Error("AIza largo");
});

check("carpeta y aprobación atada al hash de la historia", () => {
  const p = mkdtempSync(join(tmpdir(), "caso-"));
  try {
    const d = carpetaCaso(p);
    if (d !== join(p, "caso")) throw new Error(d);
    if (readFileSync(join(d, ".gitignore"), "utf8") !== "*\n") throw new Error("gitignore");
    for (const s of ["trabajo", "imagenes", "clips", "salida"]) if (!existsSync(join(d, s))) throw new Error("falta " + s);
    writeFileSync(join(d, ".gitignore"), "propio\n");
    // Un .gitignore ajeno ahora detiene carpetaCaso (T4), y sigue sin pisarse.
    let lanzo = false;
    try { carpetaCaso(p); } catch { lanzo = true; }
    if (!lanzo) throw new Error("aceptó un .gitignore distinto de *");
    if (readFileSync(join(d, ".gitignore"), "utf8") !== "propio\n") throw new Error("pisó .gitignore");
    writeFileSync(join(d, ".gitignore"), "*\n");
    if (estadoAprobacion(d) !== "sin-historia") throw new Error("sin-historia");
    writeFileSync(join(d, "historia.md"), "# Historia\n\nUna historia limpia.\n");
    if (estadoAprobacion(d) !== "sin-aprobar") throw new Error("sin-aprobar");
    aprobar(d);
    if (estadoAprobacion(d) !== "aprobada") throw new Error("aprobada");
    writeFileSync(join(d, "aprobado.json"), "{corrupto");
    if (estadoAprobacion(d) !== "sin-aprobar") throw new Error("corrupto");
    aprobar(d);
    writeFileSync(join(d, "historia.md"), "# Historia\n\nUna historia limpia!\n");
    if (estadoAprobacion(d) !== "editada") throw new Error("editada");
    rmSync(join(d, "aprobado.json"));
    writeFileSync(join(d, "historia.md"), "Escríbeme a juan.perez@empresa.cl\n");
    let msg = "";
    try { aprobar(d); } catch (e) { msg = (e as Error).message; }
    if (!msg) throw new Error("no lanzó");
    if (msg.includes("juan.perez@empresa.cl")) throw new Error("filtró el correo completo");
    if (!msg.includes("correo")) throw new Error("no menciona el tipo");
    if (existsSync(join(d, "aprobado.json"))) throw new Error("creó aprobado.json");
    rmSync(join(d, "historia.md"));
    let m2 = "";
    try { aprobar(d); } catch (e) { m2 = (e as Error).message; }
    if (!m2.startsWith("No hay historia.md en")) throw new Error("sin historia: " + m2);
  } finally { rmSync(p, { recursive: true, force: true }); }
});

check("historiaAHtml: quita secciones internas, escapa, filtra imágenes y firma sin Felipe", () => {
  // La imagen válida debe existir: sin archivo no hay <img> (I2).
  const d = mkdtempSync(join(tmpdir(), "caso-x-"));
  mkdirSync(join(d, "imagenes"));
  writeFileSync(join(d, "imagenes", "a.png"), "x");
  const md = [
    "# Mi caso", "", "Texto con <script>alert(1)</script> y **negrita**.", "",
    "![ok](imagenes/a.png)", "", "![mal](../../secreto.png)", "", "![web](http://x.cl/a.png)", "",
    "## Paso 1", "", "- uno", "- dos", "", "> detalle", "", "```", "prompt <b>", "```", "",
    "## Para Felipe: qué se tapó", "", "Felipe revisa esto", "", "## Paso 2", "", "1. a", "2. b", "",
  ].join("\n");
  const h = historiaAHtml(md, { dirCaso: d });
  if (h.includes("Para Felipe") || h.includes("qué se tapó")) throw new Error("sección interna");
  if (h.includes("<script>") || !h.includes("&lt;script&gt;")) throw new Error("sin escapar");
  if (h.includes("secreto") || h.includes("http://x.cl")) throw new Error("imagen fuera de imagenes");
  if (!h.includes("<img") || !h.includes("imagenes/a.png")) throw new Error("falta imagen válida");
  if (!h.includes("Paso 2") || !h.includes("<ol>") || !h.includes("<strong>")) throw new Error("conversión");
  if (!h.includes("@ia.punto.es")) throw new Error("sin firma");
  if (h.includes("Felipe")) throw new Error("aparece Felipe");
  rmSync(d, { recursive: true, force: true });
});

check("historiaAHtml: «Felipe» en prosa normal lanza error", () => {
  let msg = "";
  try { historiaAHtml("# T\n\nLo hizo Felipe solo.\n", { dirCaso: "/tmp/caso-x" }); } catch (e) { msg = (e as Error).message; }
  if (!msg.includes("Felipe")) throw new Error("no lanzó: " + msg);
});

check("historiaAHtml: ruta con felipe en dirCaso no dispara el error", () => {
  // Carpeta real con «felipe» en la ruta: la imagen debe existir para que haya <img> (I2).
  const d = mkdtempSync(join(tmpdir(), "felipevasquez-"));
  try {
    mkdirSync(join(d, "imagenes"));
    writeFileSync(join(d, "imagenes", "a.png"), "x");
    const h = historiaAHtml("# T\n\n![a](imagenes/a.png)\n", { dirCaso: d });
    if (!h.includes("<img") || !h.includes("felipevasquez-")) throw new Error("sin img");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("historiaAHtml: secciones internas a cualquier nivel", () => {
  const d = "/tmp/caso-x";
  const a = historiaAHtml("# T\n\n## Uno\n\nhola\n\n### Para Felipe: x\n\nsecreto interno\n\n### Otro\n\nvisible\n", { dirCaso: d });
  if (a.includes("secreto interno") || !a.includes("visible")) throw new Error("### interna");
  const b = historiaAHtml("# T\n\nhola\n\n## Para Felipe: x\n\nsecreto final\n", { dirCaso: d });
  if (b.includes("secreto final")) throw new Error("última sección");
  const c = historiaAHtml("## Para Felipe: x\n\nsecreto\n\n# Título nuevo\n\ntexto visible\n", { dirCaso: d });
  if (c.includes("secreto") || !c.includes("Título nuevo") || !c.includes("texto visible")) throw new Error("# tras ##");
  const e = historiaAHtml("## Para Felipe: x\n\nsecreto\n\n### sub interna\n\nsigue secreto2\n\n## Fin\n\nok\n", { dirCaso: d });
  if (e.includes("secreto2") || !e.includes("ok")) throw new Error("subsección interna");
});

check("historiaAHtml: symlink en imagenes/ hacia fuera no genera img", () => {
  const d = mkdtempSync(join(tmpdir(), "caso-sym-"));
  try {
    mkdirSync(join(d, "imagenes"));
    writeFileSync(join(d, "fuera.png"), "x");
    symlinkSync(join(d, "fuera.png"), join(d, "imagenes", "s.png"));
    writeFileSync(join(d, "imagenes", "ok.png"), "x");
    const h = historiaAHtml("# T\n\n![](imagenes/s.png)\n\n![](imagenes/ok.png)\n", { dirCaso: d });
    if (h.includes("s.png")) throw new Error("siguió el symlink");
    if (!h.includes("ok.png")) throw new Error("perdió la válida");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("historiaAHtml: alt con «src=» no evade la guarda de Felipe", () => {
  let msg = "";
  try {
    historiaAHtml("# T\n\n![x src=](imagenes/a.png)\n\nFelipe lo hizo\n\n![](imagenes/b.png)\n", { dirCaso: "/tmp/caso-x" });
  } catch (e) { msg = (e as Error).message; }
  if (!msg.includes("Felipe")) throw new Error("no lanzó: " + msg);
});

check("historiaAHtml: «Para Felipe» anidado en interna no reabre el contenido", () => {
  const h = historiaAHtml("# T\n\n## Para Felipe: x\n\n### Para Felipe: y\n\n### Otro\n\nINTERNO_Z\n\n## Público\n\nvisible\n", { dirCaso: "/tmp/caso-x" });
  if (h.includes("INTERNO_Z")) throw new Error("filtró contenido interno");
  if (!h.includes("Público")) throw new Error("perdió Público");
});

check("historiaAHtml: tres secciones «Para Felipe» consecutivas al final", () => {
  const h = historiaAHtml("# T\n\n## Paso\n\nvisible\n\n## Para Felipe: a\n\nINT_A\n\n## Para Felipe: b\n\nINT_B\n\n## Para Felipe: c\n\nINT_C\n", { dirCaso: "/tmp/caso-x" });
  if (/INT_[ABC]/.test(h) || !h.includes("visible")) throw new Error("filtró interno o perdió visible");
});

// --- Puerta de generar (offline: no abre Chromium ni ffmpeg) ---

/** Caso aprobado mínimo en un dir temporal; `borrador` se escribe tal cual en borrador.json. */
function casoAprobado(borrador: unknown): string {
  const d = mkdtempSync(join(tmpdir(), "caso-gen-"));
  for (const s of ["imagenes", "clips", "salida"]) mkdirSync(join(d, s));
  writeFileSync(join(d, "historia.md"), "# Cómo armé el reporte\n\n## Paso 1\n\nAbrí la planilla.\n");
  aprobar(d);
  writeFileSync(join(d, "borrador.json"), JSON.stringify(borrador));
  return d;
}
const BORRADOR_OK = {
  name: "Reporte en una tarde",
  pillar: "trabajo",
  slides: [
    { template: "Hook", props: { title: "Armé un reporte en una tarde" } },
    { template: "Step", props: { heading: "Pide la tabla primero", step: 1 } },
    { template: "Cta", props: { title: "Guárdalo para tu próximo reporte" } },
  ],
};
const conSlide = (s: unknown) => ({ ...BORRADOR_OK, slides: [...BORRADOR_OK.slides.slice(0, 2), s, BORRADOR_OK.slides[2]] });

check("puertaGenerar: caso válido no da motivos", () => {
  const d = casoAprobado(BORRADOR_OK);
  try {
    const m = puertaGenerar(d);
    if (m.length) throw new Error(m.join(" | "));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar: sin aprobar da motivo", () => {
  const d = mkdtempSync(join(tmpdir(), "caso-gen-"));
  try {
    writeFileSync(join(d, "historia.md"), "# T\n");
    writeFileSync(join(d, "borrador.json"), JSON.stringify(BORRADOR_OK));
    const m = puertaGenerar(d);
    if (!m.some((x) => /aprobad/i.test(x))) throw new Error(JSON.stringify(m));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar: falta borrador.json da motivo", () => {
  const d = casoAprobado(BORRADOR_OK);
  try {
    rmSync(join(d, "borrador.json"));
    if (!puertaGenerar(d).some((x) => x.includes("borrador.json"))) throw new Error("sin motivo");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar: clave en el borrador da motivo con «clave» sin el valor completo", () => {
  const d = casoAprobado(conSlide({ template: "Step", props: { heading: "Usa sk-abcdefghijklmnop1234" } }));
  try {
    const m = puertaGenerar(d);
    if (!m.some((x) => x.includes("clave"))) throw new Error(JSON.stringify(m));
    if (m.some((x) => x.includes("sk-abcdefghijklmnop1234"))) throw new Error("filtró la clave");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar: fondo image fuera de imagenes/ da motivo", () => {
  const d = casoAprobado(conSlide({ template: "Step", props: { heading: "Mira" }, background: { image: "/etc/x.png" } }));
  try {
    if (!puertaGenerar(d).some((x) => x.includes("imagenes/"))) throw new Error("sin motivo");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar: fondo image dentro de imagenes/ es válido", () => {
  const d = casoAprobado(conSlide({ template: "Step", props: { heading: "Mira" }, background: { image: "imagenes/p.png", overlay: 0.4 } }));
  try {
    writeFileSync(join(d, "imagenes", "p.png"), "x");
    const m = puertaGenerar(d);
    if (m.length) throw new Error(m.join(" | "));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar: Clip con archivo inexistente da motivo", () => {
  const d = casoAprobado(conSlide({ template: "Clip", props: { title: "Así se ve", archivo: "no-esta.mp4" } }));
  try {
    if (!puertaGenerar(d).some((x) => x.includes("no-esta.mp4"))) throw new Error("sin motivo");
    writeFileSync(join(d, "clips", "no-esta.mp4"), "x");
    const m = puertaGenerar(d);
    if (m.length) throw new Error("con el clip: " + m.join(" | "));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar: «Felipe» en un texto del borrador da motivo", () => {
  const d = casoAprobado(conSlide({ template: "Step", props: { heading: "Lo que hizo FELIPE" } }));
  try {
    if (!puertaGenerar(d).some((x) => /Felipe/.test(x))) throw new Error("sin motivo");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar: fondo ai da motivo (los casos no generan imágenes)", () => {
  const d = casoAprobado(conSlide({ template: "Step", props: { heading: "Mira" }, background: { ai: "x" } }));
  try {
    if (!puertaGenerar(d).some((x) => x.includes("sin fondos ai"))) throw new Error("sin motivo");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar: hookVideo da motivo", () => {
  const d = casoAprobado({ ...BORRADOR_OK, hookVideo: { prompt: "A Chilean office worker opens a spreadsheet on a laptop, close up", segundos: 5 } });
  try {
    // hookVideo con forma válida (parseBorrador lo aceptaría): el motivo debe ser el propio de los casos.
    if (!puertaGenerar(d).some((x) => x.includes("no generan video IA"))) throw new Error("sin motivo");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar: clip symlink en clips/ que apunta fuera da motivo", () => {
  const d = casoAprobado(conSlide({ template: "Clip", props: { title: "Así se ve", archivo: "s.mp4" } }));
  try {
    writeFileSync(join(d, "fuera.mp4"), "x");
    symlinkSync(join(d, "fuera.mp4"), join(d, "clips", "s.mp4"));
    if (!puertaGenerar(d).some((x) => x.includes("s.mp4"))) throw new Error("siguió el symlink");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerarDe: rechaza una historia en memoria distinta de la aprobada", () => {
  const d = casoAprobado(BORRADOR_OK);
  try {
    const borrador = readFileSync(join(d, "borrador.json"), "utf8");
    const ok = puertaGenerarDe(d, { historia: readFileSync(join(d, "historia.md"), "utf8"), borrador });
    if (ok.length) throw new Error("la aprobada da motivos: " + ok.join(" | "));
    const m = puertaGenerarDe(d, { historia: "# Otra historia\n", borrador });
    if (!m.some((x) => /aprobad/i.test(x))) throw new Error(JSON.stringify(m));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("dentroDeCaso solo acepta archivos reales dentro de <proyecto>/caso/", () => {
  const d = mkdtempSync(join(tmpdir(), "caso-tapar-"));
  try {
    const caso = carpetaCaso(join(d, "proy"));
    writeFileSync(join(caso, "historia.md"), "x");
    writeFileSync(join(d, "proy", "notas.md"), "x");
    mkdirSync(join(d, "proy", "casos"));
    writeFileSync(join(d, "proy", "casos", "h.md"), "x");
    symlinkSync(join(d, "proy", "notas.md"), join(caso, "enlace.md"));
    if (!dentroDeCaso(join(caso, "historia.md"))) throw new Error("rechaza caso/historia.md");
    if (!dentroDeCaso(join(caso, "trabajo", "..", "historia.md"))) throw new Error("rechaza ruta con ..");
    for (const [ruta, que] of [
      [join(d, "proy", "notas.md"), "archivo fuera de caso/"],
      [join(d, "proy", "casos", "h.md"), "carpeta casos/"],
      [caso, "la carpeta caso misma"],
      [join(caso, "no-existe.md"), "archivo inexistente"],
      [join(caso, "enlace.md"), "enlace que apunta fuera"],
      [join(caso, "..", "notas.md"), "salida con .."],
    ] as const) if (dentroDeCaso(ruta)) throw new Error("acepta " + que);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("dentroDeCaso: decide la carpeta caso más cercana y solo con la marca de carpetaCaso", () => {
  const d = mkdtempSync(join(tmpdir(), "caso-marca-"));
  try {
    // Proyecto que se llama literalmente «caso», sin marca: su código no es una carpeta de caso.
    mkdirSync(join(d, "caso", "src"), { recursive: true });
    writeFileSync(join(d, "caso", "src", "a.ts"), "x");
    if (dentroDeCaso(join(d, "caso", "src", "a.ts"))) throw new Error("acepta caso/src/a.ts sin marca");
    // Su carpeta de caso real (con marca) sí cuenta, aunque el proyecto se llame caso.
    const interna = carpetaCaso(join(d, "caso"));
    writeFileSync(join(interna, "historia.md"), "x");
    if (!dentroDeCaso(join(interna, "historia.md"))) throw new Error("rechaza caso/caso/historia.md con marca");
    if (dentroDeCaso(join(d, "caso", "src", "a.ts"))) throw new Error("acepta caso/src/a.ts con una caso/ interna");
    // proyecto/caso/historia.md con marca → sí.
    const caso = carpetaCaso(join(d, "proyecto"));
    writeFileSync(join(caso, "historia.md"), "x");
    if (!dentroDeCaso(join(caso, "historia.md"))) throw new Error("rechaza proyecto/caso/historia.md");
    // Carpeta madre llamada caso sin marca, con una carpeta de caso más arriba: decide la más cercana.
    mkdirSync(join(caso, "otro", "caso"), { recursive: true });
    writeFileSync(join(caso, "otro", "caso", "b.md"), "x");
    if (dentroDeCaso(join(caso, "otro", "caso", "b.md"))) throw new Error("acepta caso/ sin marca bajo una con marca");
    // Marca con otro contenido → no.
    mkdirSync(join(d, "p2", "caso"), { recursive: true });
    writeFileSync(join(d, "p2", "caso", ".gitignore"), "node_modules\n");
    writeFileSync(join(d, "p2", "caso", "h.md"), "x");
    if (dentroDeCaso(join(d, "p2", "caso", "h.md"))) throw new Error("acepta .gitignore distinto de *");
    // micaso/ → no.
    mkdirSync(join(d, "p3", "micaso"), { recursive: true });
    writeFileSync(join(d, "p3", "micaso", ".gitignore"), "*\n");
    writeFileSync(join(d, "p3", "micaso", "h.md"), "x");
    if (dentroDeCaso(join(d, "p3", "micaso", "h.md"))) throw new Error("acepta micaso/");
    // Enlace desde caso/ hacia afuera → no.
    writeFileSync(join(d, "afuera.md"), "x");
    symlinkSync(join(d, "afuera.md"), join(caso, "enlace-afuera.md"));
    if (dentroDeCaso(join(caso, "enlace-afuera.md"))) throw new Error("acepta enlace que apunta fuera");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("skills/caso/borrador-ejemplo.json pasa parseBorrador y la puerta de /caso", () => {
  const texto = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../skills/caso/borrador-ejemplo.json"), "utf8");
  const b = parseBorrador(texto);
  if (b.slides.length < 3) throw new Error("slides " + b.slides.length);
  const d = casoAprobado(JSON.parse(texto));
  try {
    const m = puertaGenerar(d);
    if (m.length) throw new Error("la puerta da motivos: " + m.join(" | "));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

await checkAsync("generarCaso: historia editada tras aprobar lanza sin escribir caso.pdf", async () => {
  const d = casoAprobado(BORRADOR_OK);
  try {
    writeFileSync(join(d, "historia.md"), "# Cómo armé el reporte\n\nCambié algo.\n");
    let msg = "";
    try { await generarCaso(d); } catch (e) { msg = (e as Error).message; }
    if (!msg) throw new Error("no lanzó");
    if (existsSync(join(d, "caso.pdf"))) throw new Error("escribió caso.pdf");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// --- Revisión final de la rama (I1, I2, T4, M1-M6, T7) ---

check("filtro I1: colas tras [ruta] y rutas relativas no dejan nombres de carpeta", () => {
  const home = "/Users/felipevasquez";
  const casos: Array<[string, string[]]> = [
    ["~/Clientes/banco andino/Contrato Secreto/plan", ["banco", "andino", "Contrato", "Secreto", "plan"]],
    ["~/Clientes/Banco  Andino/plan", ["Banco", "Andino", "plan"]],
    ["~/Clientes/Banco\tAndino/plan", ["Banco", "Andino", "plan"]],
    ["C:\\Users\\x\\banco andino\\plan", ["banco", "andino", "plan"]],
    ["en Clientes/Banco Andino/plan.md", ["Clientes", "Banco", "Andino", "plan"]],
    ["./clientes/banco-andino/plan", ["clientes", "banco", "andino", "plan"]],
    ["../banco-andino/plan", ["banco", "andino", "plan"]],
    ["$HOME/Clientes/Andino", ["Clientes", "Andino"]],
    ["%USERPROFILE%\\Clientes\\Andino", ["Clientes", "Andino"]],
  ];
  for (const [e, no] of casos) {
    if (!hallazgosSensibles(e, { home }).some((h) => h.tipo === "ruta")) throw new Error("hallazgos no ve la ruta: " + e);
    const r = taparSensible(e, { home });
    for (const x of no) if (r.texto.includes(x)) throw new Error(`queda ${x}: ${JSON.stringify(e)} -> ${JSON.stringify(r.texto)}`);
    if (!r.tapados.some((z) => z.tipo === "ruta")) throw new Error("sin ruta: " + r.texto);
    const otra = hallazgosSensibles(r.texto, { home });
    if (otra.length) throw new Error("no idempotente: " + JSON.stringify(otra) + " en " + r.texto);
  }
  if (taparSensible("en Clientes/Banco Andino/plan.md", { home }).texto !== "en [ruta]") throw new Error("relativa");
  // Un solo separador en prosa no es una ruta.
  const prosa = "la versión 2/3, y/o, 24/7, un test A/B y el formato carrusel/reel";
  const r = taparSensible(prosa, { home });
  if (r.texto !== prosa || r.tapados.length) throw new Error(r.texto);
});

check("filtro I2: el alt de una imagen propia pasa por el filtro; el destino imagenes/ se protege", () => {
  const md = "![correo juan.perez@empresa.cl](imagenes/a.png)";
  if (!hallazgosSensibles(md).some((h) => h.tipo === "correo")) throw new Error("no ve el correo del alt");
  const r = taparSensible(md);
  if (r.texto.includes("juan.perez")) throw new Error(r.texto);
  if (!r.texto.endsWith("(imagenes/a.png)")) throw new Error("tocó el destino: " + r.texto);
  if (hallazgosSensibles(r.texto).length) throw new Error("no idempotente: " + r.texto);
  const ruta = taparSensible("![~/Clientes/Banco Andino/plan](imagenes/b.png)", { home: "/Users/x" }).texto;
  if (ruta.includes("Andino")) throw new Error(ruta);
});

check("historiaAHtml I2: alt vacío y sin <img> si la imagen no existe", () => {
  const d = mkdtempSync(join(tmpdir(), "caso-alt-"));
  try {
    mkdirSync(join(d, "imagenes"));
    writeFileSync(join(d, "imagenes", "ok.png"), "x");
    const h = historiaAHtml("# T\n\n![texto ALT_SECRETO](imagenes/ok.png)\n\n![otro ALT_FALTA](imagenes/no-esta.png)\n", { dirCaso: d });
    if (h.includes("ALT_SECRETO") || h.includes("ALT_FALTA")) throw new Error("el alt llegó al HTML");
    if (!h.includes('alt=""')) throw new Error("sin alt vacío");
    if (h.includes("no-esta.png")) throw new Error("emitió <img> de una imagen que no existe");
    if ((h.match(/<img/g) ?? []).length !== 1) throw new Error("cantidad de img");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("carpetaCaso T4: lanza si caso/.gitignore existe y no es «*»", () => {
  const p = mkdtempSync(join(tmpdir(), "caso-gi-"));
  try {
    mkdirSync(join(p, "caso"));
    writeFileSync(join(p, "caso", ".gitignore"), "node_modules\n");
    let msg = "";
    try { carpetaCaso(p); } catch (e) { msg = (e as Error).message; }
    if (!msg.includes(".gitignore")) throw new Error("no lanzó: " + msg);
    if (readFileSync(join(p, "caso", ".gitignore"), "utf8") !== "node_modules\n") throw new Error("pisó .gitignore");
    writeFileSync(join(p, "caso", ".gitignore"), "  *  \n");
    carpetaCaso(p);
  } finally { rmSync(p, { recursive: true, force: true }); }
});

check("filtro M1: Stripe, Authorization Basic, URL con cualquier esquema y teléfonos fijos", () => {
  const casos: Array<[string, string, string]> = [
    ["usa sk_live_" + "a".repeat(24) + " ya", "clave", "aaaa"],
    ["usa rk_test_" + "b".repeat(20) + " ya", "clave", "bbbb"],
    ["Authorization: Basic dXNlcjpwYXNzd29yZA==", "clave", "dXNlcjpw"],
    ["conecta a postgres://user:pass@host:5432/db hoy", "enlace", "pass@host"],
    ["llama al 22 345 6789 hoy", "telefono", "345 6789"],
    ["llama al +56 2 2345 6789 hoy", "telefono", "2345 6789"],
  ];
  for (const [e, tipo, fuera] of casos) {
    const r = taparSensible(e);
    if (!r.tapados.some((x) => x.tipo === tipo)) throw new Error(`sin ${tipo}: ${e} -> ${r.texto}`);
    if (r.texto.includes(fuera)) throw new Error("queda: " + r.texto);
    if (hallazgosSensibles(r.texto).length) throw new Error("no idempotente: " + r.texto);
  }
  if (taparSensible("conecta a postgres://user:pass@host:5432/db hoy").texto !== "conecta a [enlace] hoy") throw new Error("postgres");
  const prosa = "Hice 22 pruebas con 345 líneas, el plan Basic de 2 personas y 120.000 pesos en 2026.";
  if (taparSensible(prosa).texto !== prosa) throw new Error(taparSensible(prosa).texto);
});

check("puertaGenerar M2: historia aprobada con un filtro más laxo se invalida", () => {
  const d = casoAprobado(BORRADOR_OK);
  try {
    const historia = "# Cómo armé el reporte\n\nGuardé todo en ~/Clientes/banco andino/Contrato Secreto/plan\n";
    writeFileSync(join(d, "historia.md"), historia);
    writeFileSync(join(d, "aprobado.json"), JSON.stringify({ hash: hashHistoria(historia) }));
    const m = puertaGenerar(d);
    const motivo = m.find((x) => x.includes("historia") && x.includes("ruta"));
    if (!motivo) throw new Error(JSON.stringify(m));
    if (motivo.includes("Secreto") || motivo.includes("andino")) throw new Error("filtró el valor: " + motivo);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar M3: image o archivo fuera de su lugar sí se revisan", () => {
  const anidado = casoAprobado(conSlide({ template: "Step", props: { heading: "Mira", foo: { image: "juan.perez@empresa.cl" } } }));
  const arriba = casoAprobado({ ...BORRADOR_OK, archivo: "juan.perez@empresa.cl" });
  const audio = casoAprobado(conSlide({ template: "Step", props: { heading: "Mira", audio: "juan.perez@empresa.cl" } }));
  try {
    for (const d of [anidado, arriba, audio])
      if (!puertaGenerar(d).some((x) => x.includes("correo"))) throw new Error("no revisó: " + JSON.stringify(puertaGenerar(d)));
  } finally { for (const d of [anidado, arriba, audio]) rmSync(d, { recursive: true, force: true }); }
});

check("skills/caso/historia-plantilla.md no tiene hallazgos sensibles", () => {
  const texto = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../skills/caso/historia-plantilla.md"), "utf8");
  const h = hallazgosSensibles(texto);
  if (h.length) throw new Error(JSON.stringify(h));
});

check("historiaAHtml M6: encabezados #### a ######", () => {
  const h = historiaAHtml("# T\n\n#### Cuatro\n\n##### Cinco\n\n###### Seis\n\ntexto\n", { dirCaso: "/tmp/caso-x" });
  for (const n of [4, 5, 6]) if (!h.includes(`<h${n}>`)) throw new Error("falta h" + n);
  if (h.includes("####")) throw new Error("quedó el marcador");
});

check("lineaCarpetas T7: la línea de carpetas de `sesiones` pasa por el filtro", () => {
  const s = { archivosTocados: ["/p/juan.perez@empresa.cl/a.md", "/p/src/b.ts"] } as unknown as SesionResumen;
  const l = lineaCarpetas(s, "/p");
  if (!l || l.includes("juan.perez")) throw new Error(String(l));
  if (!l.startsWith("carpetas: ") || !l.includes("src (1)")) throw new Error(l);
  if (lineaCarpetas({ archivosTocados: [] } as unknown as SesionResumen, "/p") !== null) throw new Error("vacía");
});

// --- Música de fondo del reel (offline: solo la puerta y el armado del filtro) ---

check("puertaGenerar: audio dentro de clips/ es válido", () => {
  const d = casoAprobado({ ...BORRADOR_OK, audio: "musica.m4a" });
  try {
    writeFileSync(join(d, "clips", "musica.m4a"), "x");
    const m = puertaGenerar(d);
    if (m.length) throw new Error(m.join(" | "));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar: audio que no está en clips/ da motivo", () => {
  const d = casoAprobado({ ...BORRADOR_OK, audio: "musica.m4a" });
  try {
    if (!puertaGenerar(d).some((x) => x.includes("musica.m4a") && x.includes("clips/"))) throw new Error("sin motivo");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("puertaGenerar: audio con ruta, subida o extensión rara da motivo", () => {
  for (const audio of ["/etc/x.mp3", "../x.m4a", "sub/x.m4a", "x.txt", ".m4a", ""]) {
    const d = casoAprobado({ ...BORRADOR_OK, audio });
    try {
      writeFileSync(join(d, "x.txt"), "x");
      if (!puertaGenerar(d).some((x) => x.includes("audio"))) throw new Error(`aceptó ${JSON.stringify(audio)}`);
    } finally { rmSync(d, { recursive: true, force: true }); }
  }
});

check("puertaGenerar: audio symlink en clips/ que apunta fuera da motivo", () => {
  const d = casoAprobado({ ...BORRADOR_OK, audio: "m.mp3" });
  try {
    writeFileSync(join(d, "fuera.mp3"), "x");
    symlinkSync(join(d, "fuera.mp3"), join(d, "clips", "m.mp3"));
    if (!puertaGenerar(d).some((x) => x.includes("m.mp3"))) throw new Error("siguió el symlink");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("parsearTramos: lee desde-hasta en segundos y rechaza lo inválido", () => {
  const t = parsearTramos(["12.5-26.7", "91-122.694"]);
  if (JSON.stringify(t) !== JSON.stringify([[12.5, 26.7], [91, 122.694]])) throw new Error(JSON.stringify(t));
  for (const malo of [[], ["12"], ["5-3"], ["a-b"], ["-1-4"], ["3-3"]]) {
    let lanzo = false;
    try { parsearTramos(malo); } catch { lanzo = true; }
    if (!lanzo) throw new Error(`aceptó ${JSON.stringify(malo)}`);
  }
});

check("filtroMusica: recorta cada tramo, los encadena con fundidos y cierra con fade-out", () => {
  const f = filtroMusica([[10, 20], [30, 45], [50, 52]]);
  if (!f.includes("asplit=3")) throw new Error("sin asplit: " + f);
  for (const r of ["atrim=10:20", "atrim=30:45", "atrim=50:52"]) if (!f.includes(r)) throw new Error(`falta ${r}`);
  if ((f.match(/acrossfade/g) ?? []).length !== 2) throw new Error("fundidos: " + f);
  if (!/afade=t=out/.test(f) || !f.endsWith("[musica]")) throw new Error("sin cierre: " + f);
  const uno = filtroMusica([[1, 9]]);
  if (uno.includes("acrossfade") || !uno.includes("atrim=1:9")) throw new Error("un tramo: " + uno);
});

// --- Sonido de los clips (audio "clips": cada video suena con su propio audio) ---

check("puertaGenerar: audio «clips» sin escenas Clip da motivo; con una Clip es válido", () => {
  const d = casoAprobado({ ...BORRADOR_OK, audio: "clips" });
  try {
    if (!puertaGenerar(d).some((x) => x.includes("clips") && x.includes("Clip"))) throw new Error("sin motivo");
  } finally { rmSync(d, { recursive: true, force: true }); }
  const d2 = casoAprobado({ ...conSlide({ template: "Clip", props: { title: "Así se ve", archivo: "v.mp4" } }), audio: "clips" });
  try {
    writeFileSync(join(d2, "clips", "v.mp4"), "x");
    const m = puertaGenerar(d2);
    if (m.length) throw new Error(m.join(" | "));
  } finally { rmSync(d2, { recursive: true, force: true }); }
});

check("tramosSonidoClips: cada clip suena desde su inicio hasta que entra el siguiente", () => {
  const t = tramosSonidoClips([{ inicio: 0, fin: 5 }, { inicio: 5.5, fin: 10 }], 14);
  const esperado = [{ entrada: 0, dur: 5.5 }, { entrada: 1, dur: 8.5 }];
  if (JSON.stringify(t) !== JSON.stringify(esperado)) throw new Error(JSON.stringify(t));
});

check("tramosSonidoClips: silencio antes del primer clip", () => {
  const t = tramosSonidoClips([{ inicio: 4, fin: 9 }], 12);
  const esperado = [{ entrada: null, dur: 4 }, { entrada: 0, dur: 8 }];
  if (JSON.stringify(t) !== JSON.stringify(esperado)) throw new Error(JSON.stringify(t));
});

check("filtroSonidoClips: encadena los tramos en orden y cierra con fade-out", () => {
  const f = filtroSonidoClips([{ entrada: null, dur: 4 }, { entrada: 0, dur: 5.5 }, { entrada: 1, dur: 8.5 }]);
  if (!f.includes("[1:a]atrim=0:5.5") || !f.includes("[2:a]atrim=0:8.5")) throw new Error("entradas: " + f);
  if (!f.includes("concat=n=3:v=0:a=1") || !f.includes("afade=t=out") || !f.endsWith("[sonido]")) throw new Error("cierre: " + f);
  if (!/anullsrc|aevalsrc/.test(f)) throw new Error("sin silencio inicial: " + f);
});

check("puertaGenerar: carrusel.json pasa por la misma revisión que el borrador", () => {
  const d = casoAprobado(BORRADOR_OK);
  try {
    writeFileSync(join(d, "carrusel.json"), JSON.stringify(conSlide({ template: "Step", props: { heading: "Lo que hizo Felipe" } })));
    const m = puertaGenerar(d);
    if (!m.some((x) => x.startsWith("carrusel.json") && /Felipe/.test(x))) throw new Error(JSON.stringify(m));
    writeFileSync(join(d, "carrusel.json"), JSON.stringify(conSlide({ template: "Step", props: { heading: "Mira" }, background: { image: "/etc/x.png" } })));
    if (!puertaGenerar(d).some((x) => x.startsWith("carrusel.json: slide 3"))) throw new Error("sin motivo de fondo");
    writeFileSync(join(d, "carrusel.json"), JSON.stringify(BORRADOR_OK));
    const ok = puertaGenerar(d);
    if (ok.length) throw new Error(ok.join(" | "));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("filtroAncho: video completo a lo ancho bajo los títulos, con el mismo video desenfocado detrás", () => {
  const f = filtroAncho();
  if (!f.includes("scale=1080:-2")) throw new Error("no escala a lo ancho: " + f);
  if (!/gblur/.test(f) || !f.includes("crop=1080:1920")) throw new Error("sin fondo desenfocado: " + f);
  const y = Number(/overlay=0:(\d+)/.exec(f)?.[1]);
  // Bajo los títulos (que llegan a ~840 px) y sobre la franja oscura de abajo.
  if (!(y >= 860 && y + 608 <= 1600)) throw new Error(`video en y=${y}`);
});

// --- Temporada: temporada.json con episodios, arco y aprobación propia ---
const FIX_TEMPORADA = join(dirname(fileURLToPath(import.meta.url)), "fixtures/caso/temporada");

/**
 * Copia la temporada válida de 4 episodios a un dir temporal (el fixture no se muta) y crea
 * vacío el clip `clips/demo.mp4` al que apuntan las escenas Clip (la puerta solo pide que exista).
 */
function temporadaTemporal(): string {
  const d = mkdtempSync(join(tmpdir(), "caso-temporada-"));
  cpSync(FIX_TEMPORADA, d, { recursive: true });
  mkdirSync(join(d, "clips"));
  writeFileSync(join(d, "clips", "demo.mp4"), "");
  return d;
}
const leerJson = (d: string, f: string): any => JSON.parse(readFileSync(join(d, f), "utf8"));
const escribirJson = (d: string, f: string, v: unknown): void => writeFileSync(join(d, f), JSON.stringify(v, null, 2) + "\n");
const motivosDe = (d: string): string[] => motivosTemporada(d, readFileSync(join(d, "temporada.json"), "utf8"));

check("motivosTemporada acepta una temporada válida", () => {
  const d = temporadaTemporal();
  try {
    const m = motivosDe(d);
    if (m.length) throw new Error(m.join(" | "));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("motivosTemporada rechaza 3 episodios", () => {
  const d = temporadaTemporal();
  try {
    const t = leerJson(d, "temporada.json");
    t.episodios = [t.episodios[0], t.episodios[1], { ...t.episodios[3], n: 3 }];
    escribirJson(d, "temporada.json", t);
    const m = motivosDe(d);
    if (!m.some((x) => x.includes("de 4 a 6 episodios"))) throw new Error(JSON.stringify(m));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("motivosTemporada rechaza un caption sin aviso de voz", () => {
  const d = temporadaTemporal();
  try {
    const t = leerJson(d, "temporada.json");
    t.episodios[2].caption = "Episodio 3 de la serie.";
    escribirJson(d, "temporada.json", t);
    const m = motivosDe(d);
    if (!m.some((x) => x.includes("voz generada con IA"))) throw new Error(JSON.stringify(m));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("motivosTemporada rechaza fechas en el video", () => {
  const d = temporadaTemporal();
  try {
    const ep = leerJson(d, "episodios/ep-02.json");
    ep.slides[0].props.title = "Vuelve el viernes";
    escribirJson(d, "episodios/ep-02.json", ep);
    const m = motivosDe(d);
    if (!m.some((x) => x.includes("ep-02.json") && x.includes("fecha"))) throw new Error(JSON.stringify(m));
    // Otras formas de fecha también se rechazan; la fecha en el caption sí se permite (el fixture la trae).
    for (const t of ["Nos vemos el 4 de enero", "Sale el 2027-01-04", "Hasta el SÁBADO"]) {
      ep.slides[0].props.title = t;
      escribirJson(d, "episodios/ep-02.json", ep);
      if (!motivosDe(d).some((x) => x.includes("ep-02.json") && x.includes("fecha"))) throw new Error("no rechazó: " + t);
    }
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// Ajuste tras el desafío adversarial (2026-12-18): episodios autónomos, sin Cta, en loop.
check("motivosTemporada rechaza un episodio con Cta", () => {
  const d = temporadaTemporal();
  try {
    const ep = leerJson(d, "episodios/ep-01.json");
    ep.slides.splice(3, 0, { template: "Cta", props: { title: "Guárdalo", reason: "Sigue la serie: episodio 2", handle: "@ia.punto.es" } });
    escribirJson(d, "episodios/ep-01.json", ep);
    const m = motivosDe(d);
    if (!m.includes("ep-01.json: un episodio no cierra con Cta: termina en loop hacia la primera escena")) throw new Error(JSON.stringify(m));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("motivosTemporada exige que la última escena sea un Clip (loop)", () => {
  const d = temporadaTemporal();
  try {
    const ep = leerJson(d, "episodios/ep-02.json");
    ep.slides[3] = { template: "Stat", props: { value: "3 h", label: "ahorradas cada semana" } };
    escribirJson(d, "episodios/ep-02.json", ep);
    const m = motivosDe(d);
    if (!m.some((x) => x.includes("ep-02.json") && x.includes("loop"))) throw new Error(JSON.stringify(m));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("motivosTemporada exige que la escena 1 sea un Clip", () => {
  const d = temporadaTemporal();
  try {
    const ep = leerJson(d, "episodios/ep-03.json");
    ep.slides[0].template = "Hook";
    delete ep.slides[0].props.archivo;
    escribirJson(d, "episodios/ep-03.json", ep);
    const m = motivosDe(d);
    if (!m.some((x) => x.includes("ep-03.json") && x.includes("escena 1"))) throw new Error(JSON.stringify(m));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("motivosTemporada exige de 50 a 90 palabras de narración por episodio", () => {
  const d = temporadaTemporal();
  try {
    const palabras = (n: number): string => Array.from({ length: n }, () => "dato").join(" ");
    const ep = leerJson(d, "episodios/ep-04.json");
    const conPalabras = (...ns: number[]): string[] => {
      ns.forEach((n, i) => { ep.slides[i].narracion = palabras(n); });
      escribirJson(d, "episodios/ep-04.json", ep);
      return motivosDe(d).filter((x) => x.includes("ep-04.json"));
    };
    // 49 y 91 se rechazan con el número y el rango.
    let m = conPalabras(24, 22, 3);
    if (!m.some((x) => x.includes("49") && x.includes("50 a 90 palabras"))) throw new Error("49: " + JSON.stringify(m));
    m = conPalabras(24, 24, 24, 19);
    if (!m.some((x) => x.includes("91") && x.includes("50 a 90 palabras"))) throw new Error("91: " + JSON.stringify(m));
    // Los bordes 50 y 90 pasan.
    m = conPalabras(24, 24, 24, 18);
    if (m.length) throw new Error("90: " + JSON.stringify(m));
    delete ep.slides[3].narracion;
    m = conPalabras(24, 23, 3);
    if (m.length) throw new Error("50: " + JSON.stringify(m));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("motivosTemporada exige «Episodio N de M» en cada caption", () => {
  const d = temporadaTemporal();
  try {
    const t = leerJson(d, "temporada.json");
    t.episodios[2].caption = "Episodio 3 de la serie. Esta pieza usa voz generada con IA.";
    escribirJson(d, "temporada.json", t);
    if (!motivosDe(d).some((x) => x.includes("Episodio 3 de 4"))) throw new Error("sin número");
    // El total equivocado tampoco sirve.
    t.episodios[2].caption = "Episodio 3 de 5. Esta pieza usa voz generada con IA.";
    escribirJson(d, "temporada.json", t);
    if (!motivosDe(d).some((x) => x.includes("Episodio 3 de 4"))) throw new Error("total equivocado");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("motivosTemporada: arco, numeración y borradores", () => {
  const d = temporadaTemporal();
  try {
    const base = leerJson(d, "temporada.json");
    const conEpisodios = (f: (eps: any[]) => any[]) => escribirJson(d, "temporada.json", { ...base, episodios: f(structuredClone(base.episodios)) });
    // Último momento distinto de lo-que-quedo.
    conEpisodios((e) => { e[3].momento = "el-giro"; return e; });
    if (!motivosDe(d).some((x) => x.includes("lo-que-quedo"))) throw new Error("último momento");
    // Momentos fuera de orden.
    conEpisodios((e) => { e[1].momento = "el-giro"; e[2].momento = "primer-intento"; return e; });
    if (!motivosDe(d).some((x) => /orden/.test(x))) throw new Error("orden");
    // Primer momento repetido.
    conEpisodios((e) => { e[1].momento = "problema-y-resultado"; return e; });
    if (!motivosDe(d).some((x) => x.includes("problema-y-resultado"))) throw new Error("primero repetido");
    // n no consecutivo.
    conEpisodios((e) => { e[2].n = 5; return e; });
    if (!motivosDe(d).some((x) => /\bn\b/.test(x))) throw new Error("n");
    // Borrador que no existe.
    rmSync(join(d, "episodios/ep-03.json"));
    escribirJson(d, "temporada.json", base);
    if (!motivosDe(d).some((x) => x.includes("ep-03.json"))) throw new Error("falta borrador");
    // Borrador con «Felipe»: pasa por motivosDeBorrador.
    cpSync(join(FIX_TEMPORADA, "episodios/ep-03.json"), join(d, "episodios/ep-03.json"));
    const ep = leerJson(d, "episodios/ep-03.json");
    ep.slides[1].props.body = "Felipe lo armó así.";
    escribirJson(d, "episodios/ep-03.json", ep);
    if (!motivosDe(d).some((x) => x.includes("ep-03.json") && /Felipe/.test(x))) throw new Error("Felipe");
    // JSON inválido o forma rara.
    if (!motivosTemporada(d, "{nope").length) throw new Error("JSON inválido");
    if (!motivosTemporada(d, JSON.stringify({ serie: "", episodios: [] })).length) throw new Error("forma");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("la aprobación de la temporada caduca si cambia", () => {
  const d = temporadaTemporal();
  try {
    if (estadoTemporada(d) !== "sin-aprobar") throw new Error("sin-aprobar: " + estadoTemporada(d));
    aprobarTemporada(d);
    if (!existsSync(join(d, "aprobado-temporada.json"))) throw new Error("no escribió aprobado-temporada.json");
    if (estadoTemporada(d) !== "aprobada") throw new Error("aprobada: " + estadoTemporada(d));
    const t = leerJson(d, "temporada.json");
    t.episodios[0].gancho = "Otro gancho";
    escribirJson(d, "temporada.json", t);
    if (estadoTemporada(d) !== "cambio") throw new Error("cambio: " + estadoTemporada(d));
    writeFileSync(join(d, "aprobado-temporada.json"), "{corrupto");
    if (estadoTemporada(d) !== "sin-aprobar") throw new Error("corrupto");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("la aprobación de la temporada caduca si cambia un guion", () => {
  const d = temporadaTemporal();
  try {
    aprobarTemporada(d);
    if (estadoTemporada(d) !== "aprobada") throw new Error("aprobada: " + estadoTemporada(d));
    // Editar ep-02.json después de aprobar → "cambio".
    const original = readFileSync(join(d, "episodios/ep-02.json"), "utf8");
    const ep = JSON.parse(original);
    ep.slides[1].props.body = "Otro guion.";
    escribirJson(d, "episodios/ep-02.json", ep);
    if (estadoTemporada(d) !== "cambio") throw new Error("ep-02 editado: " + estadoTemporada(d));
    // Volver al texto aprobado → "aprobada" de nuevo.
    writeFileSync(join(d, "episodios/ep-02.json"), original);
    if (estadoTemporada(d) !== "aprobada") throw new Error("restaurado: " + estadoTemporada(d));
    // Intercambiar el contenido de dos guiones también cambia el hash.
    const e3 = readFileSync(join(d, "episodios/ep-03.json"), "utf8");
    writeFileSync(join(d, "episodios/ep-02.json"), e3);
    writeFileSync(join(d, "episodios/ep-03.json"), original);
    if (estadoTemporada(d) !== "cambio") throw new Error("intercambiados: " + estadoTemporada(d));
    writeFileSync(join(d, "episodios/ep-02.json"), original);
    writeFileSync(join(d, "episodios/ep-03.json"), e3);
    // Un guion que falta → "cambio" (no se puede confirmar lo aprobado).
    rmSync(join(d, "episodios/ep-04.json"));
    if (estadoTemporada(d) !== "cambio") throw new Error("falta ep-04: " + estadoTemporada(d));
    let msg = "";
    try { aprobarTemporada(d); } catch (e) { msg = (e as Error).message; }
    if (!msg.includes("ep-04.json")) throw new Error("aprobó sin ep-04: " + msg);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("quitarCtaAgregado: el episodio sin Cta no recibe el Cta que agrega validateDraft", () => {
  const ep = JSON.parse(readFileSync(join(FIX_TEMPORADA, "episodios/ep-01.json"), "utf8"));
  const b = parseBorrador(JSON.stringify(ep));
  const spec = borradorASpec(b, { format: "reel" });
  if (spec.slides[spec.slides.length - 1]!.template !== Cta) throw new Error("validateDraft ya no agrega el Cta: revisa el test");
  const sin = quitarCtaAgregado(b, spec);
  if (sin.slides.length !== ep.slides.length || sin.slides[sin.slides.length - 1]!.template !== Clip) throw new Error(`quedaron ${sin.slides.length} escenas`);
  // Un borrador que trae su propio Cta lo conserva.
  const conCta = parseBorrador(JSON.stringify({ ...ep, slides: [...ep.slides, { template: "Cta", props: { title: "Guárdalo" } }] }));
  const spec2 = borradorASpec(conCta, { format: "reel" });
  if (quitarCtaAgregado(conCta, spec2).slides.length !== spec2.slides.length) throw new Error("quitó un Cta propio");
});

// --- Episodios con voz clonada: audios en caso/voz/ ---

/**
 * Temporada temporal con ep-01 narrado en las escenas 1, 2 y 3 (la escena 4 es el Clip del
 * loop, sin voz; con 50 a 90 palabras no alcanza con dos escenas); aprobada salvo `aprobada: false`.
 */
function temporadaConVoz(aprobada = true): string {
  const d = temporadaTemporal();
  const ep = leerJson(d, "episodios/ep-01.json");
  ep.slides[0].narracion = "Armé mi reporte semanal   en una tarde.";
  escribirJson(d, "episodios/ep-01.json", ep);
  writeFileSync(join(d, "audio.mp3"), "audio de prueba");
  if (aprobada) aprobarTemporada(d);
  return d;
}
const H1 = hashNarracion("Armé mi reporte semanal en una tarde.");
const H2 = hashNarracion("Primero le pedí a Claude la tabla con los datos de la semana, sin gráficos, para revisar con calma cada número y cada total.");
const H3 = hashNarracion("Este es el pedido que usé: arma una tabla con ventas por día y marca en rojo lo que no cuadre.");

check("rutaVoz usa dos dígitos para episodio y escena", () => {
  if (rutaVoz(1, 3) !== "voz/ep-01-s03.mp3") throw new Error(rutaVoz(1, 3));
  if (rutaVoz(12, 10) !== "voz/ep-12-s10.mp3") throw new Error(rutaVoz(12, 10));
});

check("vozPendiente lista las escenas narradas sin audio", () => {
  const d = temporadaConVoz();
  try {
    const p = vozPendiente(d, 1);
    if (JSON.stringify(p.map((x) => x.escena)) !== "[1,2,3]") throw new Error(JSON.stringify(p));
    if (!p[0]!.archivo.endsWith("voz/ep-01-s01.mp3") || !p[2]!.archivo.endsWith("voz/ep-01-s03.mp3")) throw new Error(JSON.stringify(p));
    // El texto es la narración limpia (la que se narra de verdad).
    if (p[0]!.texto !== "Armé mi reporte semanal en una tarde.") throw new Error(p[0]!.texto);
    if (p[0]!.hash !== H1 || p[1]!.hash !== H2 || p[2]!.hash !== H3 || !/^[0-9a-f]{12}$/.test(H1)) throw new Error("hash: " + JSON.stringify(p));
    registrarVoz(d, 1, 1, p[0]!.hash, join(d, "audio.mp3"));
    registrarVoz(d, 1, 2, p[1]!.hash, join(d, "audio.mp3"));
    registrarVoz(d, 1, 3, p[2]!.hash, join(d, "audio.mp3"));
    if (vozPendiente(d, 1).length) throw new Error("siguen pendientes: " + JSON.stringify(vozPendiente(d, 1)));
    if (readFileSync(join(d, rutaVoz(1, 3)), "utf8") !== "audio de prueba") throw new Error("no copió el mp3");
    // Sin el mp3 (aunque esté el .json) vuelve a faltar.
    rmSync(join(d, rutaVoz(1, 3)));
    if (JSON.stringify(vozPendiente(d, 1).map((x) => x.escena)) !== "[3]") throw new Error("mp3 borrado");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("vozPendiente detecta narración cambiada", () => {
  const d = temporadaConVoz();
  try {
    registrarVoz(d, 1, 1, H1, join(d, "audio.mp3"));
    if (JSON.stringify(vozPendiente(d, 1).map((x) => x.escena)) !== "[2,3]") throw new Error("registrada");
    const ep = leerJson(d, "episodios/ep-01.json");
    ep.slides[0].narracion = "Armé mi reporte mensual en una tarde.";
    escribirJson(d, "episodios/ep-01.json", ep);
    aprobarTemporada(d); // el guion cambió: se re-aprueba antes de pedir voz
    const p = vozPendiente(d, 1);
    if (JSON.stringify(p.map((x) => x.escena)) !== "[1,2,3]") throw new Error(JSON.stringify(p));
    // Solo espacios distintos no cuenta como cambio: es el mismo texto limpio.
    ep.slides[0].narracion = "Armé mi reporte semanal en una tarde.  ";
    escribirJson(d, "episodios/ep-01.json", ep);
    aprobarTemporada(d);
    if (JSON.stringify(vozPendiente(d, 1).map((x) => x.escena)) !== "[2,3]") throw new Error("espacios");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("registrarVoz rechaza destinos fuera de voz/", () => {
  const d = temporadaConVoz();
  const fuera = mkdtempSync(join(tmpdir(), "caso-fuera-"));
  try {
    symlinkSync(fuera, join(d, "voz"));
    let msg = "";
    try { registrarVoz(d, 1, 1, H1, join(d, "audio.mp3")); } catch (e) { msg = (e as Error).message; }
    if (!msg) throw new Error("registró a través de un enlace hacia fuera");
    if (existsSync(join(fuera, "ep-01-s01.mp3"))) throw new Error("escribió fuera");
    // El archivo de destino como enlace simbólico hacia fuera también se rechaza.
    rmSync(join(d, "voz"));
    mkdirSync(join(d, "voz"));
    symlinkSync(join(fuera, "x.mp3"), join(d, rutaVoz(1, 1)));
    msg = "";
    try { registrarVoz(d, 1, 1, H1, join(d, "audio.mp3")); } catch (e) { msg = (e as Error).message; }
    if (!msg || existsSync(join(fuera, "x.mp3"))) throw new Error("siguió el enlace del destino");
    // Una escena sin narración no lleva audio.
    msg = "";
    try { registrarVoz(d, 1, 4, H1, join(d, "audio.mp3")); } catch (e) { msg = (e as Error).message; }
    if (!msg) throw new Error("registró una escena sin narración");
  } finally {
    rmSync(d, { recursive: true, force: true });
    rmSync(fuera, { recursive: true, force: true });
  }
});

check("puertaEpisodio exige la temporada aprobada y los audios", () => {
  const d = temporadaConVoz(false);
  try {
    writeFileSync(join(d, "historia.md"), "# Reporte\n\n## Paso 1\n\nPedí la tabla.\n");
    aprobar(d);
    const sin = puertaEpisodio(d, 1);
    if (!sin.some((m) => m.includes("temporada"))) throw new Error(JSON.stringify(sin));
    aprobarTemporada(d);
    const m = puertaEpisodio(d, 1);
    if (!m.some((x) => x.includes("faltan 3 audios de voz"))) throw new Error(JSON.stringify(m));
    registrarVoz(d, 1, 1, H1, join(d, "audio.mp3"));
    registrarVoz(d, 1, 2, H2, join(d, "audio.mp3"));
    registrarVoz(d, 1, 3, H3, join(d, "audio.mp3"));
    const ok = puertaEpisodio(d, 1);
    if (ok.length) throw new Error(JSON.stringify(ok));
    // Un episodio que no está en la temporada.
    if (!puertaEpisodio(d, 9).some((x) => x.includes("9"))) throw new Error("episodio 9");
    // La historia sin aprobar también bloquea.
    rmSync(join(d, "aprobado.json"));
    if (!puertaEpisodio(d, 1).some((x) => x.includes("historia"))) throw new Error("historia");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("registrarVoz rechaza un audio generado con un texto que ya no es el del guion", () => {
  const d = temporadaConVoz();
  try {
    // voz-pendiente da el texto A; con A se genera el audio.
    const a = vozPendiente(d, 1).find((x) => x.escena === 1)!;
    // El guion pasa a B y la temporada se re-aprueba.
    const ep = leerJson(d, "episodios/ep-01.json");
    ep.slides[0].narracion = "Armé mi reporte mensual en dos tardes.";
    escribirJson(d, "episodios/ep-01.json", ep);
    aprobarTemporada(d);
    // Registrar el mp3 de A se rechaza y no escribe nada.
    let msg = "";
    try { registrarVoz(d, 1, 1, a.hash, join(d, "audio.mp3")); } catch (e) { msg = (e as Error).message; }
    if (!msg.includes("no es del texto actual")) throw new Error("registró el audio de A como B: " + msg);
    if (existsSync(join(d, rutaVoz(1, 1))) || existsSync(join(d, "voz/ep-01-s01.json"))) throw new Error("escribió en voz/");
    // La escena sigue pendiente, ahora con el hash de B; con ese sí se registra.
    const b = vozPendiente(d, 1).find((x) => x.escena === 1)!;
    if (b.texto !== "Armé mi reporte mensual en dos tardes." || b.hash === a.hash) throw new Error(JSON.stringify(b));
    registrarVoz(d, 1, 1, b.hash, join(d, "audio.mp3"));
    if (vozPendiente(d, 1).some((x) => x.escena === 1)) throw new Error("siguió pendiente con el hash de B");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("vozPendiente y registrarVoz exigen la temporada aprobada (sin aprobar o con cambios)", () => {
  const d = temporadaConVoz(false);
  try {
    const rechaza = (fn: () => unknown, texto: string): void => {
      let msg = "";
      try { fn(); } catch (e) { msg = (e as Error).message; }
      if (!msg.includes(texto)) throw new Error(`sin «${texto}»: ${msg}`);
    };
    rechaza(() => vozPendiente(d, 1), "no está aprobada");
    rechaza(() => registrarVoz(d, 1, 1, H1, join(d, "audio.mp3")), "no está aprobada");
    if (existsSync(join(d, "voz"))) throw new Error("creó voz/ sin temporada aprobada");
    aprobarTemporada(d);
    vozPendiente(d, 1);
    // Editar un guion después de aprobar vuelve a cerrar la puerta.
    const ep = leerJson(d, "episodios/ep-02.json");
    ep.slides[1].props.body = "Otro guion.";
    escribirJson(d, "episodios/ep-02.json", ep);
    rechaza(() => vozPendiente(d, 1), "cambió");
    rechaza(() => registrarVoz(d, 1, 1, H1, join(d, "audio.mp3")), "cambió");
    if (existsSync(join(d, rutaVoz(1, 1)))) throw new Error("registró con la temporada cambiada");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("motivosTemporada rechaza «PARTIR» en los textos de un episodio", () => {
  const d = temporadaTemporal();
  try {
    const ep = leerJson(d, "episodios/ep-02.json");
    ep.slides[1].props.body = "Escríbeme PARTIR y te ayudo.";
    escribirJson(d, "episodios/ep-02.json", ep);
    if (!motivosDe(d).some((x) => x.includes("ep-02.json") && x.includes("PARTIR"))) throw new Error("no rechazó PARTIR en el video");
    cpSync(join(FIX_TEMPORADA, "episodios/ep-02.json"), join(d, "episodios/ep-02.json"));
    const t = leerJson(d, "temporada.json");
    t.episodios[1].caption += " Escríbeme PARTIR.";
    escribirJson(d, "temporada.json", t);
    if (!motivosDe(d).some((x) => x.includes("episodio 2") && x.includes("PARTIR"))) throw new Error("no rechazó PARTIR en el caption");
    // Solo la palabra completa: «repartir» o «a partir» no cuentan.
    t.episodios[1].caption = "Episodio 2 de 4, para repartir. Esta pieza usa voz generada con IA a partir de mi voz.";
    escribirJson(d, "temporada.json", t);
    const m = motivosDe(d);
    if (m.length) throw new Error(JSON.stringify(m));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("motivosTemporada exige al menos una escena narrada por episodio", () => {
  const d = temporadaTemporal();
  try {
    const ep = leerJson(d, "episodios/ep-03.json");
    for (const s of ep.slides) delete s.narracion;
    escribirJson(d, "episodios/ep-03.json", ep);
    if (!motivosDe(d).some((x) => x.includes("ep-03.json") && x.includes("narración"))) throw new Error("aceptó un episodio mudo");
    // Narración solo con espacios tampoco cuenta (la rechaza ya la revisión del borrador).
    ep.slides[0].narracion = "   ";
    escribirJson(d, "episodios/ep-03.json", ep);
    if (!motivosDe(d).some((x) => x.includes("ep-03.json") && /narraci/.test(x))) throw new Error("aceptó narración vacía");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

check("origen del episodio: /publicar solo acepta el reel que salió de la temporada aprobada actual", () => {
  const raiz = mkdtempSync(join(tmpdir(), "caso-origen-"));
  const d = join(raiz, "caso");
  try {
    cpSync(FIX_TEMPORADA, d, { recursive: true });
    mkdirSync(join(d, "clips"));
    writeFileSync(join(d, "clips", "demo.mp4"), "");
    aprobarTemporada(d);
    const reel = join(d, "salida", "ep-01", "reel.mp4");
    mkdirSync(dirname(reel), { recursive: true });
    writeFileSync(reel, "video v1");
    const vacio = (p: string[]) => { if (p.length) throw new Error(p.join(" | ")); };
    const tiene = (p: string[], s: string) => { if (!p.some((x) => x.includes(s))) throw new Error(`esperaba «${s}»: ${p.join(" | ")}`); };
    tiene(problemasOrigenEpisodio(reel), "origen.json");
    escribirOrigen(reel, 1, hashTemporada(d)!);
    vacio(problemasOrigenEpisodio(reel));
    // Por un enlace simbólico fuera de salida/ también se revisa (ruta real).
    const atajo = join(raiz, "atajo.mp4");
    symlinkSync(reel, atajo);
    vacio(problemasOrigenEpisodio(atajo));
    // El reel cambió después de generarlo.
    writeFileSync(reel, "video cambiado");
    tiene(problemasOrigenEpisodio(atajo), "no es el que generó");
    writeFileSync(reel, "video v1");
    // Guion cambiado sin aprobar: no se programa.
    const ep = leerJson(d, "episodios/ep-01.json");
    ep.slides[0].props = { ...ep.slides[0].props, title: "Otro titular" };
    escribirJson(d, "episodios/ep-01.json", ep);
    tiene(problemasOrigenEpisodio(reel), "no está aprobada");
    // Re-aprobada: el reel viejo salió de la versión anterior.
    aprobarTemporada(d);
    tiene(problemasOrigenEpisodio(reel), "versión anterior");
    // Un origen de otro episodio tampoco sirve.
    escribirOrigen(reel, 2, hashTemporada(d)!);
    tiene(problemasOrigenEpisodio(reel), "otro episodio");
    // Lo que no es un episodio no se mira.
    vacio(problemasOrigenEpisodio(join(raiz, "no-existe", "reel.mp4")));
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});

check("colaCortada: un audio que termina con voz está cortado; uno que baja a silencio no", () => {
  // Medidas reales del piloto (dB de las últimas ventanas de 50 ms).
  if (!colaCortada([-24.8, -26.9, -25.1])) throw new Error("final a −25 dB debía contar como cortado");
  if (!colaCortada([-31.9, -33.2, -34.9])) throw new Error("final a −35 dB (la «s» cortada) debía contar como cortado");
  if (colaCortada([-44.7, -64.4, -63.3])) throw new Error("final a −63 dB es limpio");
  if (colaCortada([-30, -Infinity])) throw new Error("silencio digital es limpio");
  if (colaCortada([])) throw new Error("sin medidas no hay corte que avisar");
  if (colaCortada([COLA_UMBRAL_DB])) throw new Error("justo en el umbral no cuenta");
});

check("revisarCola: el motivo da el nivel y el camino (pausas + empalmar o --aceptar-cola), sin gastar", () => {
  const m = revisarCola("x.mp3", () => [-40, -26.4]);
  if (!m || !m.includes("-26 dB") || !m.includes("empalmar") || !m.includes("--aceptar-cola") || !m.includes("Felipe")) throw new Error(String(m));
  if (revisarCola("x.mp3", () => [-40, -70]) !== null) throw new Error("un final limpio no da motivo");
});

check("pausasDe: lee silencedetect en pares inicio–fin", () => {
  const err = "[silencedetect] silence_start: 2.769705\n[silencedetect] silence_end: 2.994943 | silence_duration: 0.22\n[silencedetect] silence_start: 4.744308\n[silencedetect] silence_end: 4.92 | x\n[silencedetect] silence_start: 7.1";
  const p = pausasDe(err);
  if (p.length !== 2 || Math.abs(p[1]!.desde - 4.744308) > 1e-6 || p[1]!.hasta !== 4.92) throw new Error(JSON.stringify(p));
});

check("filtroEmpalme: A hasta el corte con salida suave, pausa, B con entrada suave y silencio al final", () => {
  const f = filtroEmpalme(4.83);
  for (const x of ["atrim=0:4.83", "afade=t=out:st=4.78:d=0.05", "afade=t=in:d=0.02", "aevalsrc=0:d=0.12", "concat=n=3:v=0:a=1", "apad=pad_dur=0.25"]) {
    if (!f.includes(x)) throw new Error(`falta ${x}: ${f}`);
  }
  let lanzo = false;
  try { filtroEmpalme(0); } catch { lanzo = true; }
  if (!lanzo) throw new Error("un corte en 0 no sirve");
});

check("motivosTemporada: un titular de Clip de más de 7 palabras no pasa", () => {
  const d = temporadaTemporal();
  try {
    const ep = leerJson(d, "episodios/ep-02.json");
    const i = ep.slides.findIndex((x: any) => x.template === "Clip");
    ep.slides[i].props.title = "Te enseño a crear tu app de finanzas con IA";
    escribirJson(d, "episodios/ep-02.json", ep);
    if (!motivosDe(d).some((m) => m.includes("ep-02.json") && m.includes("10 palabras"))) throw new Error(motivosDe(d).join(" | "));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

await done();
