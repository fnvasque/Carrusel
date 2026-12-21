---
name: caso
description: Use when Felipe escribe «/caso», «cuenta cómo hice…», «arma el caso de este proyecto» o pide convertir un proyecto hecho con Claude en una historia paso a paso (PDF, carrusel y reel sin voz, con la música del proyecto si la hay) o en una temporada de episodios narrados con la voz clonada para @ia.punto.es.
---

# /caso — contar cómo se hizo un proyecto

Convierte las conversaciones de Claude de un proyecto en una historia paso a paso que alguien
que está aprendiendo pueda seguir, y después en un PDF, un carrusel y un reel sin voz. Con el
**modo temporada** (más abajo), la historia se corta en 4 a 6 episodios narrados con la voz
clonada. Todo
queda en `<proyecto>/caso/` (ignorada por git). **Nunca publica ni toca el calendario.**

Todos los comandos se llaman así (la ruta del proyecto siempre absoluta):

```
npm --prefix ~/Documents/Claude/Carrusel run -s caso -- <sub> "<proyecto>" …
```

Si las conversaciones están en otra carpeta (por ejemplo la carpeta madre), agrega
`--sesiones-de "<carpeta>"` a `sesiones`, `trozar` y `numeros`.

## Reglas de privacidad (no se negocian)

- Clientes, empresas y personas reales se cambian por **roles** («una clienta», «la empresa
  de logística», «una colega»). Nunca nombres reales, ni de pila ni apodos.
- Nunca copies salidas de herramientas (resultados de comandos, archivos leídos) a la historia
  ni a los resúmenes. Los prompts sí, sin nombres, rutas ni datos.
- Sin rutas, correos, teléfonos, RUT, claves ni enlaces privados.
- La pieza firma como **@ia.punto.es** con «Sigue la serie: proyectos reales con IA»; **nunca con el nombre Felipe**.
- Nada de esto se commitea en el repo Carrusel.

## Flujo

1. **Qué logro contar.** Pregúntale a Felipe qué logro quiere contar si no lo dijo. Corre
   `sesiones` y **propón** cuáles pertenecen a ese logro (por tema de los mensajes, fechas y
   carpetas tocadas). Si es una carpeta con varios proyectos mezclados, di cuáles sesiones dejas
   fuera y por qué. **Espera a que Felipe confirme.**

2. **Números y trozos.** Con los ids confirmados corre `numeros` y `trozar`. Lanza **un
   subagente por trozo**: pásale la ruta de su archivo (`<proyecto>/caso/trabajo/<id>-NN.md`) y
   esta instrucción:
   > Lee solo este archivo: <ruta>. No abras ningún otro archivo ni carpeta.
   > Resume en español este trozo de una conversación: qué quería la persona, qué referencias
   > usó, qué se probó, qué falló y cómo se arregló, y los prompts clave. Reemplaza clientes,
   > empresas y personas por roles. No copies salidas de herramientas, rutas, enlaces ni datos.
   > Devuelve solo el resumen.

   Nunca pegues trozos crudos en la historia; trabaja con los resúmenes.

3. **Archivos e imágenes.** Lee los archivos del proyecto que sean versiones o análisis
   (`_v2`, notas, guiones) para entender cómo avanzó. Mira las imágenes candidatas y **descarta
   las que muestren datos** (nombres, correos, pantallas con información de clientes). Copia las
   elegidas con `imagen "<proyecto>" "<ruta>"` y úsalas como `![](imagenes/<nombre>)`.

4. **Historia.** Escribe `caso/historia.md` con `historia-plantilla.md` (en esta carpeta), en
   lenguaje de aprendiz: frases cortas, una idea por párrafo, ejemplos simples, sin jerga sin
   explicar. Luego:
   - corre `tapar "<proyecto>/caso/historia.md"`;
   - haz **tu propia pasada** buscando clientes, empresas y personas (nombres, apodos, iniciales)
     y cámbialos por roles;
   - en `## Para Felipe: qué se tapó` copia solo el **resumen por tipo y cantidad** que imprimió
     `tapar` (por ejemplo «ruta: 3, correo: 1») y los reemplazos por rol, **nunca el valor original**.

   Las secciones `## Para Felipe: …` no salen en el PDF.

5. **Parar.** Muéstrale la historia completa a Felipe y **detente**. Solo si responde en el chat
   escribiendo **«apruebo»** o **«aprobada»** corre `aprobar`. Cualquier otra respuesta («dale»,
   «ok», «se ve bien») no es aprobación: pregúntale si la aprueba. Si pide cambios,
   edita, vuelve a correr `tapar` y vuelve a mostrarla. Si la historia cambia después de
   aprobarla, hay que aprobarla de nuevo (la puerta lo exige).

6. **Pieza.** Escribe `caso/borrador.json`:
   - Formato `Borrador` de `~/Documents/Claude/Carrusel/src/calendario/draft.ts`; plantillas y
     sus props en `src/remix/templates-catalog.ts` (Hook, Step, Prompt, Screen, Stat, Clip, Cta…).
     Ejemplo válido: `borrador-ejemplo.json` en esta carpeta.
   - Fondos: solo `color`, `gradient` o `image` con un archivo de `imagenes/`. **Nunca fondos
     `ai` ni `hookVideo`** (la puerta los rechaza). Lo normal es **no poner fondo**: las plantillas
     escriben en tinta oscura sobre papel claro, y un color, degradado o imagen oscuros dejan el
     texto ilegible (solo `Clip` va sobre negro con texto claro). Para mostrar el proyecto usa una
     escena `Clip`.
   - Si el reel muestra video del proyecto: `clip "<proyecto>" "<video>" <desde> <hasta> <nombre>`
     y una escena `Clip` con `"archivo": "<nombre>.mp4"`.
   - Cierre con `Cta`: `"handle": "@ia.punto.es"` y `"reason": "Sigue la serie: proyectos reales con IA"`.
     Los episodios de una temporada **no** llevan Cta (ver el modo temporada). Ningún texto dice
     «Felipe».
   - El reel es **sin voz** (no pongas `narracion`). Los episodios de una temporada sí llevan
     voz: eso va en el modo temporada.
   - **Proyectos de video: el reel es casi todo video.** Si el proyecto es un video (con su
     canción), arma el reel con escenas `Clip` que llevan el texto de cada paso encima (`title` y
     `label`; **sin `highlight`**: el subrayado lima sobre el video molesta) y cierra con `Cta`. Si
     el video es horizontal, recórtalo con `--ancho`: sale completo a lo ancho bajo los títulos,
     con el mismo video desenfocado detrás (sin `--ancho` el reel lo recorta al centro y se
     pierden los lados). Recorta los clips con `--con-sonido` y pon
     `"audio": "clips"`: cada clip suena con su propio audio, así la música siempre coincide con
     lo que se ve. Cada clip suena desde su inicio hasta que entra el siguiente (el último cubre
     el `Cta` y baja con fade-out), y nunca más allá de lo que recortaste.
     - Para que un tramo de la canción siga sin saltos en varias escenas, corta los clips
       seguidos: el siguiente empieza donde terminó de sonar el anterior. Cuánto suena cada
       escena depende de su texto; calcúlalo con `specTiming` y `rangosClips` antes de recortar.
     - Elige solo tramos que **no digan ni muestren nada confidencial** (nombres de personas,
       clientes, empresas, la IA con nombre propio): revisa la letra con sus tiempos
       (transcripción o timeline del proyecto) y mira los cuadros (hoja de contacto a 1 cuadro/s).
       Deja ~1 s de margen antes de cada palabra o pantalla prohibida. Instrumentales y coros
       suelen servir.
     - Así, el carrusel se queda con una sola lámina (el carrusel no lleva video). Escribe su
       versión en `caso/carrusel.json` (mismo formato; pasa por la misma puerta).
   - **Música de fondo sin clips:** si el reel es de láminas y el proyecto tiene canción propia,
     arma la pista con `musica "<proyecto>" "<canción>" musica <desde-hasta>…` y pon
     `"audio": "musica.m4a"`.
   - Con música o clips con sonido, dile a Felipe qué tramos usaste y qué quedó fuera, y pídele que
     lo escuche antes de usarlo: tú no puedes oírlo.

   Corre `generar "<proyecto>"` (o `--solo-pdf` para revisar primero la guía). Si la puerta da
   motivos, corrígelos en `borrador.json` y repite. Arreglar el borrador nunca toca `historia.md`.
   Si el motivo es que la historia no está aprobada o cambió, vuelve al paso 5: muéstrasela a
   Felipe; nunca corras `aprobar` sin su aprobación explícita en el chat. Muéstrale a Felipe las rutas del PDF, el carrusel y el reel, y
   los **avisos** (puntaje y revisión visual) tal cual. No publiques ni toques el calendario.
   Felipe mira cada slide del carrusel y el reel completo antes de usarlos: la aprobación de la
   historia no cubre lo que dicen o muestran las piezas generadas. Si pide cambios, edita
   `borrador.json` y vuelve a correr `generar`; nada se da por listo hasta que él lo diga.

## Modo temporada

Una temporada cuenta un proyecto en **4 a 6 episodios** de 20 a 30 s, narrados con la voz
clonada de Felipe. **Cada episodio se entiende solo**: quien lo ve no vio el anterior. Los
pasos 1 a 5 del flujo de arriba son iguales: primero se aprueba la historia. Después, en este orden:

**Modelo de voz: `text2speech_v2` con `variant: "elevenlabs"`.** Felipe lo eligió en la prueba
de voz del 2026-12-18 (suena más a él que `seed_audio`). Clon: «ia.punto.es»
(`voice_type: "element"`, `voice_id: "4a95145d-5554-4269-99f5-47b24946f104"`). La muestra
actual suena algo plana; si Felipe graba una más animada, el clon nuevo reemplaza este id.
Para más energía, escribe la narración como se habla en un reel: frases cortas, preguntas y
exclamaciones.

1. **Escribir la temporada.** Con la historia aprobada, escribe `caso/temporada.json` y un
   guion por episodio en `caso/episodios/ep-NN.json` (`ep-01.json`, `ep-02.json`…).
   - `temporada.json`: `serie` (nombre corto, hasta 40 caracteres) y `episodios`. Cada episodio
     lleva `n` (1, 2, 3…), `momento`, `gancho` (el gancho visual de la escena 1, que se entiende solo),
     `caption` y `borrador` (`ep-NN.json`).
   - Los momentos van en este orden: `problema-y-resultado`, `primer-intento`,
     `lo-que-se-rompio`, `el-giro`, `lo-que-quedo`. El primero y el último van una sola vez:
     el primero abre la temporada y el último la cierra.
   - Cada `ep-NN.json` es un borrador con el mismo formato que `borrador.json`. El guion va en la
     `narracion` de cada escena: de 3 a 24 palabras por escena y **de 50 a 90 palabras en todo
     el episodio** (20 a 30 s; la puerta lo exige).
   - **Escena 1: un `Clip` con el gancho visual** (el resultado o el problema, no un título) y
     texto grande que se entienda sin audio. Lleva el rótulo `<serie> · N/total` chico en su
     `label` (por ejemplo «Construí un bot · 2/5»). La puerta exige que la escena 1 sea `Clip`.
   - **Una lección práctica por episodio**, con el pedido a Claude visible en pantalla (por
     ejemplo una escena `Prompt` con el pedido tal cual).
   - **Sin `Cta`** (la puerta lo rechaza). **La última escena es un `Clip`**: vuelve a lo visual
     para que el final empalme con el inicio (loop).
   - Los episodios salen con subtítulos quemados siempre: escribe la narración para leerse
     también.
   - El video **nunca** lleva fechas ni días («el viernes», «4 de enero»). Ningún texto dice
     «Felipe».
   - Un episodio **no** usa `"audio": "clips"`: taparía la voz.
   - **Forma que aprobó Felipe en el piloto (Finflow, 2026-12-19)**, sobre todo para el
     episodio 1: (1) `Clip` con el dolor y el resultado, y el gancho «te enseño a hacerlo»
     (titular corto, ≤ 7 palabras); (2) `Step` con los dolores concretos que tenía antes;
     (3) `Step` con cómo partió (la primera herramienta y por qué la rehízo con Claude);
     (4) `Clip` «así quedó»; (5) `Clip` final con una **mini demo** que recorre las secciones
     de la app y anuncia el próximo episodio. La app se graba en su tema oscuro (en Finflow,
     Noir) y el borrador lleva `"pace": "rapido"`.

2. **Aprobar los guiones.** Muéstrale a Felipe **todos los guiones de una vez** (la narración de
   cada escena, el gancho y el caption de cada episodio). Solo si responde **«apruebo»** o
   **«aprobada»** corre `aprobar-temporada`. Cualquier otra respuesta no es aprobación. Si
   `aprobar-temporada` da motivos, corrígelos y vuelve a mostrarle los guiones. Si cambias
   `temporada.json` o cualquier guion después, la aprobación caduca: hay que aprobar de nuevo.

3. **Voz (cuesta créditos de Higgsfield).**
   - Corre `list_voices` y busca el clon de Felipe (`voice_type: "element"`). Anota su id.
   - `voz-pendiente` y `voz` solo corren con la temporada **aprobada** tal como está: si no, se
     detienen con un error (vuelve al paso 2).
   - Por cada episodio, corre `voz-pendiente <n>`. Devuelve un JSON con `escena`, `texto`, `hash`
     (12 caracteres) y `archivo` (ruta absoluta) de cada escena que aún no tiene audio.
   - Por cada escena pendiente, corre `estimate_audio_cost` con su texto.
   - **Muéstrale a Felipe el total estimado de toda la temporada y espera su OK.** No llames a
     `generate_audio` antes de ese OK.
   - Con el OK, por cada escena: `generate_audio` con el modelo que Felipe eligió (ver arriba),
     `voice_type: "element"` y el id del clon. Descarga el audio con `curl` a la carpeta
     temporal (el scratchpad) y regístralo con `voz <n> <escena> <hash> "<mp3>"`, con el `hash`
     que dio `voz-pendiente` para **ese mismo texto** (el que le pasaste a `generate_audio`). Si
     `voz` dice que el audio no es del texto actual, el guion cambió después de pedir la voz: ese
     audio no sirve; vuelve a correr `voz-pendiente`.
   - **`voz` revisa solo que el audio termine en silencio** y rechaza el que llega cortado
     (pasa con audios de Higgsfield de ~7 s). Si lo rechaza, **avísale a Felipe antes de volver
     a gastar**: repetir la frase entera no sirvió en el piloto (3 intentos). Lo que funcionó:
     generar solo la última frase, buscar la pausa anterior con `pausas <mp3>` y unir con
     `empalmar <a.mp3> <corte_s> <b.mp3> <salida.mp3>`; el empalme se registra con el `hash` del
     texto completo de la escena. Si Felipe escuchó el audio y está bien, `--aceptar-cola`.
     Las cotizaciones de Higgsfield vencen a las 2 horas: si vencieron, manda los mismos
     parámetros.
   - Si Higgsfield falla o no quedan créditos: **detente y avísale a Felipe.** **Nunca** uses
     Kokoro ni otra voz como respaldo: una voz distinta rompe la serie.
   - Si cambia el texto de una escena, su audio queda viejo: `voz-pendiente` la vuelve a listar.
     Regenerar el audio de una escena nueva o cambiada **vuelve a costar**: corre de nuevo
     `estimate_audio_cost`, muéstrale a Felipe el costo y **espera su OK** antes de
     `generate_audio`. El OK anterior no cubre audios nuevos.

4. **Generar los episodios.** Corre `generar-episodio <n>` por cada episodio. Sale en
   `caso/salida/ep-NN/reel.mp4`. Si la puerta da motivos, corrígelos y repite. Muéstrale a
   Felipe cada reel y sus avisos: **Felipe mira cada reel** antes de usarlo.

5. **Material de pantalla.** Lo que se ve sale de la app corriendo **en local con datos
   ficticios**, nunca con datos reales. Graba con `scripts/caso/telefono.mjs` (la app dentro de
   un celular, bajo el titular del Clip; solo acepta `localhost`): cada proyecto tiene sus
   tomas en `<proyecto>/caso/grabar.mjs` (fuera de git; Finflow tiene uno de ejemplo) y se
   corre con `node caso/grabar.mjs <carpeta> [toma]`. Graba en el tema oscuro de la app. En Finflow: `scripts/demo-video/seed-demo.mjs` contra
   Supabase local. **Un clip nuevo por episodio**, grabado en local con datos ficticios: no
   recicles la misma demo en varios episodios. Graba la pantalla y recorta cada momento con
   `clip`. Revisa cada clip:
   **sin nombres, correos, bancos ni montos reales, y sin socios por nombre.** Lo que ya no se
   puede mostrar funcionando se cuenta con lo que haya (capturas revisadas, el código o el chat
   con la IA); nunca se recrea como si fuera real.

6. **Caption de cada episodio** (va en el `caption` de `temporada.json`):
   - un gancho al inicio;
   - **`Episodio N de M`** literal (M = total de episodios; la puerta lo exige);
   - «los episodios anteriores están en el perfil», **sin enlaces** (la puerta y /publicar
     rechazan enlaces, rutas, correos y claves en el caption);
   - la fecha del episodio siguiente (solo en el caption, nunca en el video);
   - la frase **`voz generada con IA`** (la puerta la exige);
   - los hashtags base;
   - una frase que invite a enviarlo a quien le sirva.
   Para programar cada episodio se usa `/publicar` desde `Carrusel-render`. Si la fecha del
   siguiente cambia después de aprobar, cámbiala solo en el caption que le pasas a `/publicar`:
   editar `temporada.json` haría caducar la aprobación.

## Comandos

| Comando | Qué hace |
|---|---|
| `sesiones <proyecto>` | Lista conversaciones: id, fechas, tamaño, carpetas y primeros 3 mensajes (tapados) |
| `trozar <proyecto> <id…>` | Escribe `caso/trabajo/<id>-NN.md` (ya tapados) |
| `numeros <proyecto> <id…>` | Escribe `caso/numeros.json` |
| `tapar <archivo>` | Tapa datos sensibles en un archivo de `caso/` e imprime tipo y cantidad |
| `imagen <proyecto> <ruta>` | Copia la imagen a `caso/imagenes/` |
| `clip <proyecto> <video> <desde> <hasta> <nombre> [--con-sonido] [--ancho]` | Recorta un clip a `caso/clips/` (sin audio, salvo `--con-sonido`; `--ancho`: video horizontal completo bajo los títulos) |
| `musica <proyecto> <audio> <nombre> <desde-hasta…>` | Une tramos de una canción en `caso/clips/<nombre>.m4a`, con fundidos cortos |
| `aprobar <proyecto>` | Aprueba `caso/historia.md` (solo tras el «apruebo» o «aprobada» de Felipe) |
| `generar <proyecto> [--solo-pdf]` | Genera `caso/caso.pdf`, el carrusel y el reel en `caso/salida/` |
| `aprobar-temporada <proyecto>` | Revisa y aprueba `caso/temporada.json` y los guiones de `episodios/` (solo tras el «apruebo» o «aprobada» de Felipe) |
| `voz-pendiente <proyecto> <n>` | JSON con las escenas del episodio `n` sin audio al día: `escena`, `texto`, `hash` y `archivo` (exige la temporada aprobada) |
| `voz <proyecto> <n> <escena> <hash> <mp3> [--aceptar-cola]` | Registra el audio de una escena en `caso/voz/`; `hash` es el de `voz-pendiente` para el texto con que se generó el audio (exige la temporada aprobada); rechaza un audio cortado al final salvo `--aceptar-cola` |
| `pausas <mp3>` | Pausas entre frases del audio: dónde cortar para empalmar |
| `empalmar <a.mp3> <corte_s> <b.mp3> <salida.mp3>` | Une A hasta `corte_s` con B (repara un final cortado sin regenerar todo) |
| `generar-episodio <proyecto> <n>` | Genera `caso/salida/ep-NN/reel.mp4` con la voz de `caso/voz/` |
