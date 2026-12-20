# Series de construcción de proyectos — plan de implementación

> **Para agentes:** SUB-SKILL REQUERIDO: usa superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans para implementar este plan tarea por tarea. Los pasos usan casillas (`- [ ]`).

**Meta:** que `/caso` produzca temporadas de episodios narrados con la voz clonada de Felipe (generada en Higgsfield) y que `/publicar` los programe aunque la semana no tenga planificador.

**Arquitectura:** la voz se genera fuera del render: Claude la pide a Higgsfield durante `/caso` y deja un audio por escena en `caso/voz/`. El render aprende a usar esos audios en vez de sintetizar con Kokoro. `/caso` suma un archivo `temporada.json` (episodios, momentos del arco y captions) con su propia aprobación y genera un reel por episodio. `/publicar` crea un `plan.json` vacío cuando la semana no tiene uno.

**Stack:** TypeScript (tsx), zod, React SSR para plantillas, Playwright y ffmpeg para el render, MCP de Higgsfield (solo desde el skill, nunca desde el código).

**Spec:** `docs/superpowers/specs/2026-12-18-series-proyectos-design.md`

## Restricciones globales

- Puerta de calidad: `npm run typecheck && npm test` en 0 al cerrar cada tarea; `npm run test:reel` en las tareas que tocan el render (tareas 2 y 4).
- Los tests son offline: sin red, sin Higgsfield y sin ffprobe/ffmpeg en `npm test` (la duración del audio se inyecta).
- Firma: `@ia.punto.es`; ningún texto de pieza dice «Felipe» (la puerta de `/caso` ya lo revisa).
- Línea de firma nueva, en todas partes: `Sigue la serie: proyectos reales con IA` (reemplaza `Te ayudo a partir con la IA en tu trabajo`).
- Cierre de cada episodio menos el último: Cta con `reason` = `Sigue la serie: episodio <N+1>`. El último: `Sigue la serie: próxima temporada`.
- El video nunca lleva fechas ni días de la semana; la fecha del episodio siguiente va solo en el caption.
- Cada caption de episodio contiene literalmente `voz generada con IA`.
- Temporada: de 4 a 6 episodios. Momentos del arco, en este orden y sin repetir el primero ni el último: `problema-y-resultado`, `primer-intento`, `lo-que-se-rompio`, `el-giro`, `lo-que-quedo`.
- Sin respaldo con Kokoro en episodios: si falta el audio de una escena narrada, no se genera.
- Rama `claude/series-proyectos`; nunca push a `main`. Commits en español.
- `knowledge/` y `render.json` no se tocan.

## Foco de revisión

1. **Texto de narración cambiado después de generar el audio**: el audio dice otra cosa que el guion. Se espera que la puerta lo detecte (hash del texto guardado junto al audio) y pida regenerar. Test en la tarea 4.
2. **Fecha o día escrito en el video** («el viernes», «4 de enero») dentro de un borrador de episodio: se espera que la puerta lo rechace. Test en la tarea 3.
3. **`temporada.json` editado después de aprobarlo**: se espera que la aprobación caduque, como ya pasa con `historia.md`. Test en la tarea 3.
4. **Semana sin plan con dos episodios programados seguidos**: el segundo debe sumarse al plan que creó el primero, no crear otro ni fallar. Test en la tarea 5.
5. **Audio de narración fuera de `caso/voz/`** (ruta con `..` o enlace simbólico): se espera rechazo, igual que con los clips. Test en la tarea 4.

---

### Tarea 1: firma y cierre nuevos

**Archivos:**
- Modificar: `src/theme.ts:55`
- Modificar: `skills/caso/SKILL.md`, `skills/caso/borrador-ejemplo.json`, `skills/publicar/SKILL.md` (donde digan «Te ayudo a partir…»)
- Test: `test/smoke.ts:761-763` y `test/smoke.ts:929`, `test/publicar.ts:525`

Nota para quien revise: estos tests se cambian porque **la spec cambia el texto de la firma**, no para que pasen. Dilo así en el commit.

- [ ] **Paso 1:** en `test/smoke.ts` cambia las expectativas a la línea nueva: `assert.doesNotMatch(h, /Sigue la serie/)`, `assert.match(conLinea, /Sigue la serie: proyectos reales con IA/)` y `assert.match(h, /Sigue la serie: proyectos reales con IA/)`. En `test/publicar.ts:525` usa el caption `"Sigue la serie. @ia.punto.es #ia"`.
- [ ] **Paso 2:** corre `npx tsx test/smoke.ts`. Esperado: FALLA en las dos aserciones de la línea.
- [ ] **Paso 3:** en `src/theme.ts` pon `linea: "Sigue la serie: proyectos reales con IA"`. En los dos skills y en `borrador-ejemplo.json`, reemplaza el `reason` del Cta y la regla de firma por la línea nueva y explica el cierre por episodio (ver Restricciones globales).
- [ ] **Paso 4:** corre `npm run typecheck && npm test`. Esperado: 0.
- [ ] **Paso 5:** commit `series: firma «Sigue la serie» en lugar de «Te ayudo a partir» (la spec cambia el texto)`.

### Tarea 2: narración desde audios ya hechos

**Archivos:**
- Modificar: `src/reel/voz.ts` (función nueva)
- Modificar: `src/reel/renderReel.ts` (opción nueva en `RenderReelOptions`)
- Test: `test/reel-voz.ts`

**Interfaces:**
- Produce: `narrarDesdeArchivos(textos: (string | undefined)[], archivos: (string | undefined)[], duracion?: (path: string) => number): (Narracion | undefined)[]` en `src/reel/voz.ts`. El resultado tiene el mismo largo que `textos`. Lanza `Error` con el texto `falta el audio de la escena <i+1>` si una escena tiene texto y no tiene archivo. Con texto `undefined` devuelve `undefined` aunque haya archivo. `duracion` por defecto es `duracionAudio`.
- Produce: `RenderReelOptions.vocesArchivo?: (string | undefined)[]`. Si viene, `renderReelResult` usa `narrarDesdeArchivos(textos, opts.vocesArchivo)` y **nunca** llama a `narrarEscenas` ni a Kokoro. Pide `voz` distinto de `false`; con `voz: false` se ignora.

- [ ] **Paso 1:** en `test/reel-voz.ts` agrega:
  - `check("narrarDesdeArchivos usa el archivo y su duración", …)`: con `textos = ["hola mundo", undefined]`, `archivos = ["/x/a.mp3", "/x/b.mp3"]` y `duracion = () => 2.5`, el resultado es `[{ path: "/x/a.mp3", segundos: 2.5 }, undefined]`.
  - `check("narrarDesdeArchivos lanza si falta el audio de una escena narrada", …)`: con `textos = [undefined, "texto"]` y `archivos = [undefined, undefined]`, lanza un error que incluye `falta el audio de la escena 2`.
- [ ] **Paso 2:** corre `npx tsx test/reel-voz.ts`. Esperado: FALLA (`narrarDesdeArchivos` no existe).
- [ ] **Paso 3:** implementa `narrarDesdeArchivos` en `src/reel/voz.ts` y la opción `vocesArchivo` en `renderReelResult`, en el mismo punto donde hoy se llama a `narrarEscenas`.
- [ ] **Paso 4:** corre `npm run typecheck && npm test && npm run test:reel`. Esperado: 0.
- [ ] **Paso 5:** commit `reel: narración desde audios ya hechos, sin Kokoro`.

### Tarea 3: `temporada.json` y su aprobación

**Archivos:**
- Crear: `src/caso/temporada.ts`
- Modificar: `src/caso/aprobacion.ts` (reutilizar el hash para un segundo archivo)
- Modificar: `src/caso/cli.ts` (subcomando `aprobar-temporada`)
- Test: `test/caso.ts`

**Interfaces:**
- Produce, en `src/caso/temporada.ts`:
  - `MOMENTOS = ["problema-y-resultado", "primer-intento", "lo-que-se-rompio", "el-giro", "lo-que-quedo"] as const`
  - `TemporadaSchema` (zod): `{ serie: string (1 a 40 caracteres), episodios: Episodio[] }`, con `Episodio = { n: number (int, 1 en adelante, consecutivo), momento: typeof MOMENTOS[number], gancho: string, caption: string, borrador: string (/^ep-\d{2}\.json$/) }`.
  - `motivosTemporada(dirCaso: string, texto: string): string[]`: vacío si está bien. Revisa la forma (zod), que tenga de 4 a 6 episodios, que `n` vaya de 1 a N, que los momentos sigan el orden de `MOMENTOS` (se pueden repetir los del medio, pero el primero es `problema-y-resultado` y el último `lo-que-quedo`), que cada caption incluya `voz generada con IA`, que cada `episodios/<borrador>` exista dentro de la carpeta del caso y pase `motivosDeBorrador`, que el Cta del episodio N tenga el `reason` de las Restricciones globales y que ningún texto del borrador tenga fechas o días (regex: `/\b(lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\b|\b\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b|\b\d{4}-\d{2}-\d{2}\b/i`).
  - `aprobarTemporada(dirCaso: string): void` y `estadoTemporada(dirCaso: string): "aprobada" | "sin-aprobar" | "cambio"`, guardados en `aprobado-temporada.json` con el mismo esquema de hash que `aprobado.json`.
- Consume: `motivosDeBorrador` de `src/caso/generar.ts` (hay que exportarla) y `hashHistoria` de `src/caso/aprobacion.ts`.

- [ ] **Paso 1:** en `test/caso.ts`, con una carpeta temporal que tenga una temporada válida de 4 episodios (crea los fixtures en `test/fixtures/caso/temporada/`), agrega:
  - `check("motivosTemporada acepta una temporada válida", …)`: el resultado es `[]`.
  - `check("motivosTemporada rechaza 3 episodios", …)`: un motivo incluye `de 4 a 6 episodios`.
  - `check("motivosTemporada rechaza un caption sin aviso de voz", …)`: un motivo incluye `voz generada con IA`.
  - `check("motivosTemporada rechaza fechas en el video", …)`: con `"title": "Vuelve el viernes"` en `ep-02.json`, un motivo incluye `ep-02.json` y `fecha`.
  - `check("motivosTemporada exige el cierre del episodio siguiente", …)`: con el Cta del episodio 1 en `"Sigue la serie"`, un motivo incluye `Sigue la serie: episodio 2`.
  - `check("la aprobación de la temporada caduca si cambia", …)`: `aprobarTemporada` → `estadoTemporada` es `"aprobada"`; se edita `temporada.json` → es `"cambio"`.
- [ ] **Paso 2:** corre `npx tsx test/caso.ts`. Esperado: FALLA (el módulo no existe).
- [ ] **Paso 3:** implementa `src/caso/temporada.ts` y exporta `motivosDeBorrador` desde `generar.ts`. Agrega en `cli.ts` el subcomando `aprobar-temporada <proyecto>`, que llama a `aprobarTemporada` solo si `motivosTemporada` sale vacío.
- [ ] **Paso 4:** corre `npm run typecheck && npm test`. Esperado: 0.
- [ ] **Paso 5:** commit `caso: temporada.json con episodios, arco y aprobación propia`.

### Tarea 4: generar un episodio con la voz clonada

**Archivos:**
- Crear: `src/caso/episodio.ts`
- Modificar: `src/caso/cli.ts` (subcomandos `voz-pendiente` y `generar-episodio`)
- Test: `test/caso.ts` (puerta, offline) y `test/caso-media.ts` (render real, en `test:reel`)

**Interfaces:**
- Consume: `motivosTemporada`, `estadoTemporada` (tarea 3); `RenderReelOptions.vocesArchivo` (tarea 2).
- Produce, en `src/caso/episodio.ts`:
  - `rutaVoz(n: number, escena: number): string` → `voz/ep-NN-sKK.mp3` (relativa a la carpeta del caso, con dos dígitos cada uno).
  - `vozPendiente(dirCaso: string, n: number): { escena: number; texto: string; archivo: string }[]`: escenas narradas del episodio `n` sin audio o con audio desactualizado. El audio está al día si existe `voz/ep-NN-sKK.json` con `{ "texto": <narración limpia> }` igual a la narración actual.
  - `registrarVoz(dirCaso: string, n: number, escena: number, mp3: string): void`: copia `mp3` a `rutaVoz` y escribe su `.json` con el texto actual. Rechaza si el destino resuelto queda fuera de `voz/`.
  - `puertaEpisodio(dirCaso: string, n: number): string[]`: une `puertaGenerar` (historia aprobada), `estadoTemporada === "aprobada"`, `motivosTemporada` y `vozPendiente(...).length === 0` (el motivo es `faltan N audios de voz: corre voz-pendiente`).
  - `generarEpisodio(dirCaso: string, n: number): Promise<{ reel: string; avisos: string[] }>`: lanza con los motivos de la puerta; si no, renderiza `episodios/ep-NN.json` como reel en `salida/ep-NN/reel.mp4` con `vocesArchivo` y la mezcla de clips que ya usa `generarCaso`. No genera carrusel ni PDF.
- CLI: `voz-pendiente <proyecto> <n>` imprime el JSON de `vozPendiente` con las rutas absolutas; `voz <proyecto> <n> <escena> <mp3>` llama a `registrarVoz`; `generar-episodio <proyecto> <n>` llama a `generarEpisodio`.

- [ ] **Paso 1:** en `test/caso.ts` agrega:
  - `check("vozPendiente lista las escenas narradas sin audio", …)`: un episodio con narración en las escenas 1 y 3 devuelve las escenas `[1, 3]` con `archivo` terminado en `voz/ep-01-s01.mp3` y `voz/ep-01-s03.mp3`.
  - `check("vozPendiente detecta narración cambiada", …)`: después de `registrarVoz` de la escena 1, se edita su narración en `ep-01.json`, y vuelve a aparecer la escena 1.
  - `check("registrarVoz rechaza destinos fuera de voz/", …)`: un enlace simbólico `voz` hacia fuera de la carpeta hace lanzar un error.
  - `check("puertaEpisodio exige la temporada aprobada y los audios", …)`: sin aprobar → un motivo incluye `temporada`; aprobada y sin audios → un motivo incluye `faltan 2 audios de voz`.
- [ ] **Paso 2:** corre `npx tsx test/caso.ts`. Esperado: FALLA.
- [ ] **Paso 3:** implementa `src/caso/episodio.ts` y los tres subcomandos.
- [ ] **Paso 4:** en `test/caso-media.ts` agrega un `checkAsync("generarEpisodio produce un reel con la voz de los archivos", …)` que arma los audios con ffmpeg (tono de 2 s), genera el episodio y comprueba que `salida/ep-01/reel.mp4` existe y tiene una pista de audio.
- [ ] **Paso 5:** corre `npm run typecheck && npm test && npm run test:reel`. Esperado: 0.
- [ ] **Paso 6:** commit `caso: generar episodios con la voz clonada desde caso/voz/`.

### Tarea 5: `/publicar` crea el plan si la semana no tiene uno

**Archivos:**
- Modificar: `src/publicar/programar.ts:126-134`
- Modificar: `src/publicar/cli.ts:40` (`semanasConPlan` deja de ser un requisito en `revisar`; se mantiene como dato)
- Test: `test/publicar.ts`

**Interfaces:**
- Produce: `planVacio(semana: string): Plan` en `src/publicar/programar.ts`, que devuelve `{ semana, zona: "America/Santiago", experimento: { variable: null, motivo: "series-proyectos: semana sin planificador" }, piezas: [] }` y pasa `PlanSchema`.
- Cambio: en `programarBloqueado`, si no existe `plan.json`, el plan base es `planVacio(semana)` y el archivo se escribe y se commitea junto con la pieza (en el mismo commit y el mismo orden de pasos que hoy). En un `--dry-run` no se escribe nada.

- [ ] **Paso 1:** en `test/publicar.ts` agrega:
  - `check("programar crea plan.json si la semana no lo tiene", …)`: con las dependencias falsas que ya usa el archivo y sin `plan.json`, el resultado sale `programada: true` y el plan escrito tiene 1 pieza y `experimento.variable === null`.
  - `check("el segundo episodio se suma al plan creado por el primero", …)`: dos `programar` seguidos en la misma semana dejan 2 piezas en un solo `plan.json`.
  - `check("dry-run sin plan no escribe nada", …)`: no existe `plan.json` después.
  - Borra el test que esperaba `la semana … aún no tiene plan` **solo si existe** y explica en el commit que la spec cambia ese comportamiento.
- [ ] **Paso 2:** corre `npx tsx test/publicar.ts`. Esperado: FALLA.
- [ ] **Paso 3:** implementa `planVacio` y el cambio en `programarBloqueado`.
- [ ] **Paso 4:** corre `npm run typecheck && npm test`. Esperado: 0.
- [ ] **Paso 5:** commit `publicar: crea el plan de la semana cuando no hay planificador`.

### Tarea 6: skills, regla y documentación

**Archivos:**
- Modificar: `skills/caso/SKILL.md` (sección nueva «Modo temporada»)
- Modificar: `skills/publicar/SKILL.md`
- Modificar: `kb-plantilla/_calendario/reglas.json`
- Modificar: `README.md` (una línea sobre las temporadas)

Contenido que la sección «Modo temporada» debe fijar, en este orden:
1. Después de aprobar la historia, escribir `temporada.json` y `episodios/ep-NN.json` (los guiones van en la `narracion` de cada escena, de 3 a 24 palabras). Los primeros 2 segundos del episodio muestran el resultado o el problema: la escena 1 es un `Clip` de la demo, con el rótulo `<serie> · N/total` en su `label`.
2. Mostrarle a Felipe todos los guiones de una vez. Solo con «apruebo» o «aprobada» corre `aprobar-temporada`.
3. Voz: `list_voices` para encontrar el clon de Felipe (`voice_type: "element"`). Correr `voz-pendiente`. Por cada escena, `estimate_audio_cost` y mostrarle a Felipe el total de la temporada **antes** de generar. Con su OK, `generate_audio` usando el modelo que Felipe eligió en la prueba de voz (`text2speech_v2` variante `elevenlabs` o `seed_audio`). Descargar el audio con `curl` a la carpeta temporal y registrarlo con `voz`. Si Higgsfield falla o no hay créditos, se detiene y avisa; **nunca** se usa Kokoro.
4. `generar-episodio` por cada episodio; Felipe mira cada reel.
5. Material de pantalla: grabar la app en local con datos ficticios (en Finflow: `scripts/demo-video/seed-demo.mjs` contra Supabase local) y recortar con `clip`. Revisar cada clip: sin nombres, correos, bancos ni montos reales, sin socios por nombre.
6. Caption de cada episodio: gancho, enlace a los episodios anteriores, fecha del siguiente, `voz generada con IA` y hashtags base.

En `skills/publicar/SKILL.md`: los episodios son las piezas de la semana (ya no son «extra») y, si la semana no tiene plan, `programar` lo crea.

En `reglas.json`, agrega:
```json
{
  "id": "series-proyectos",
  "desde": "2027-01-04",
  "formato": "reel",
  "descripcion": "Series de construcción de proyectos: temporadas de 4 a 6 episodios narrados con la voz clonada, demo con datos ficticios, cierre «Sigue la serie»; planificador pausado",
  "fuente": "docs/superpowers/specs/2026-12-18-series-proyectos-design.md"
}
```

- [ ] **Paso 1:** escribe los cambios.
- [ ] **Paso 2:** corre `npm run typecheck && npm test`. Esperado: 0 (si hay un test que valida `reglas.json`, debe aceptar la entrada).
- [ ] **Paso 3:** commit `series: modo temporada en /caso, /publicar sin planificador y regla series-proyectos`.

### Tarea 7: puesta en marcha (con Felipe, sin código)

Cada paso que cambia algo fuera del repo necesita el OK explícito de Felipe en el chat.

- [ ] **Paso 1:** abrir PR desde `claude/series-proyectos` y pedir la revisión independiente `/codex:adversarial-review` (toca la publicación). Merge solo con el OK de Felipe.
- [ ] **Paso 2:** Felipe crea su clon con `create_voice` (el widget graba o sube muestras).
- [ ] **Paso 3:** prueba de voz: con `estimate_audio_cost` y el OK de Felipe, generar 3 frases en español chileno con `text2speech_v2/elevenlabs` y con `seed_audio`. Felipe elige el motor y queda anotado en `skills/caso/SKILL.md`.
- [ ] **Paso 4:** pausar sin borrar el planificador: la rutina de la nube del domingo (`RemoteTrigger`, deshabilitar) y la tarea local `planificador-ia-es-kb` (`update_scheduled_task`, deshabilitar). Confirmar con `list` que quedaron pausadas.
- [ ] **Paso 5:** actualizar la memoria: el pivote a coaching queda reemplazado por `series-proyectos` desde 2027-01-04, y la evaluación es al cerrar la segunda temporada (alcance en 28 días > 1.000, seguidores nuevos > 50, visionado medio > 6 s, episodios 2 en adelante con al menos la mitad de las vistas del 1).
- [ ] **Paso 6:** primera temporada, Finflow: `/caso` en modo temporada; los episodios 1 a 3 quedan programados desde el lunes 2027-01-04 (lunes, miércoles y viernes).
