# Series de construcción de proyectos — diseño

Fecha: 2026-12-18 · Estado: borrador para aprobar · Reemplaza: el pivote a coaching (2026-10-28)

## Por qué

@ia.punto.es no crece: en los últimos 28 días tuvo 50 cuentas de alcance y 6 seguidores nuevos.
En las 37 piezas desde octubre casi no hay guardados ni compartidos, nadie escribió «PARTIR», y la
gente se va en la primera escena (visionado medio de 1,6 a 5 s). Desde octubre hubo cinco cambios
de enfoque. Todos cambiaron temas, formato o reglas, y todos mantuvieron lo mismo: una IA elige y
escribe, no hay una persona reconocible y un sistema automático decide. Los lectores fríos repiten
la queja de no saber de quién habla la cuenta ni de dónde sale el dato.

**Meta nueva (de Felipe):** que la cuenta junte una audiencia importante. Ya no es generar
clientes de coaching.

**Idea (de Felipe):** enseñar a usar la IA con proyectos prácticos, en series de video que
muestran la construcción de proyectos reales que él hizo con Claude.

**Para quién es el episodio (de Felipe):** quien lo ve entiende qué se puede lograr y quiere ver
el siguiente. No es un tutorial para replicar paso a paso.

**Restricción (de Felipe):** su voz real clonada sí, su cara todavía no.

## Metas, no-metas y anti-metas

**Metas**
- Una razón clara para seguir la cuenta: «aquí veo a alguien construir cosas de verdad con IA».
- Que cada episodio deje ganas de ver el siguiente, y que se note en las vistas de los episodios
  2 y siguientes y en los seguidores que llegan desde los reels.
- Que se oiga una persona desde el primer segundo (la voz clonada de Felipe).

**No-metas (por ahora)**
- Tutoriales largos para replicar. Video largo para YouTube (enfoque C, se deja para después).
- Conversaciones de coaching y el cierre «PARTIR».
- Mostrar la cara.

**Anti-metas (es un fracaso aunque funcione técnicamente)**
- Que la máquina vuelva a elegir de qué hablar: el contenido sale solo de proyectos reales.
- Resultados inflados o inventados. Si algo falló, el episodio lo cuenta.
- Datos sin contexto («9 de 9 posts…» sin decir de quién o qué).
- Exponer clientes, empresas, personas, rutas o claves (se mantienen las reglas de `/caso`).

## Enfoques considerados

- **A. Temporadas por proyecto, armadas desde `/caso` (elegido por Felipe).** Cada proyecto es
  una temporada de episodios cortos con la voz clonada. `/caso` crece para cortar la historia en
  episodios y se reutilizan el render y `/publicar`. Felipe elige el proyecto y aprueba los
  guiones, y el planificador automático se pausa. A favor: cada pieza sale de algo que pasó, se
  nota la persona y la continuidad viene incluida. En contra: depende de tener proyectos que
  contar y de unos minutos de Felipe por temporada.
- **B. El planificador actual, alimentado con proyectos.** Es más automático, pero conserva lo
  que no funcionó: la máquina decide qué contar y cómo.
- **C. Un video largo por proyecto, cortado en clips.** Sirve en dos plataformas, pero cuesta
  mucho más por proyecto y sin cara es difícil sostener un video largo. Se pospone hasta validar
  la serie corta.

## Diseño

### La temporada
- Un proyecto es una temporada de **4 a 6 episodios**. *(Mi decisión: suficiente para un arco
  completo sin que el proyecto se agote.)*
- El arco tiene cinco momentos: el problema y el resultado final, el primer intento, lo que se
  rompió, el giro y lo que quedó (y lo que viene). Cada episodio cubre uno.
- ~~Cada episodio dura **30 a 60 s**~~ *(reemplazado por el ajuste: 20 a 30 s)*, va narrado por
  la voz clonada y muestra en pantalla lo real del proyecto (capturas, clips, el resultado
  funcionando).
- **Los primeros 2 segundos muestran el resultado o el problema, no un título.** *(Mi decisión:
  todos los reels medidos desde octubre pierden a la gente en la escena 1.)*
- ~~Cada episodio termina con un gancho al siguiente («y ahí el bot dejó de responder…») y con el
  cierre «Sigue la serie: episodio N+1».~~ *(Reemplazado por el ajuste: sin Cta, el episodio
  termina en loop.)* La fecha del siguiente va **solo en el caption**, nunca
  en el video. *(Mi decisión: así un atraso no obliga a volver a renderizar ni a pagar la voz otra
  vez.)*
- El cierre nuevo reemplaza «Te ayudo a partir…» y «PARTIR» **en toda la cuenta**: en
  `src/theme.ts`, en la puerta y en los skills `/caso` y `/publicar`. *(Mi decisión: la meta
  cambió para toda la cuenta, no solo para la serie.)*
- El rótulo de portada lleva la serie y el número («Construí un bot · 2/5») y el caption enlaza
  los episodios anteriores. *(Mi decisión.)*
- La firma sigue siendo @ia.punto.es. El nombre «Felipe» no aparece en pantalla ni en el texto.
- El caption de cada episodio dice que la voz está generada con IA a partir de la voz de su
  autor. *(Mi decisión: es honesto, Instagram pide marcar el contenido sintético realista y
  además calza con el tema de la cuenta.)*

### Ritmo
- **3 episodios por semana** (lunes, miércoles y viernes), en los horarios actuales del mix.
  Una temporada dura unas dos semanas. *(Mi decisión: es el ritmo actual.)*
- Sin carruseles semanales. Al cerrar una temporada puede salir un carrusel de resumen con el
  PDF de `/caso` como guía. *(Mi decisión: opcional, no bloquea nada.)*

### Cómo se produce un episodio (flujo)
1. Felipe elige el proyecto de la temporada.
2. `/caso` hace lo que ya hace: lee las sesiones, las resume por trozos, tapa datos sensibles y
   escribe `historia.md`. Felipe la aprueba con «apruebo», como hoy.
3. **Nuevo en `/caso`:** a partir de la historia aprobada escribe `temporada.json`, que guarda la
   lista de episodios con el momento del arco, el gancho al siguiente y el guion narrado de cada
   uno. Felipe aprueba los guiones de toda la temporada de una vez.
4. **Nuevo en `/caso`:** `generar` produce un reel por episodio (`salida/ep-01.mp4`…) con
   `narracion` en las escenas y la voz clonada.
5. Felipe mira cada reel. Con su OK, `/publicar` programa cada episodio en su día. `/publicar`
   ya existe y hoy funciona solo desde `Carrusel-render`. Hoy solo programa en semanas que ya
   tienen `plan.json` y sus piezas son «extra». **Cambio:** si la semana no tiene plan,
   `/publicar` lo crea con solo los episodios, y estos pasan a ser las piezas de la semana.
   *(Mi decisión: sin el planificador nadie más crea el plan.)*

### Voz clonada (vía Higgsfield)
- Felipe crea su clon en Higgsfield con `create_voice`: el widget graba o sube muestras de su
  voz. No hace falta una cuenta propia de ElevenLabs. *(Decisión de Felipe.)*
- La voz se genera **dentro del flujo de `/caso`**, no en el render: Claude ya conduce `/caso`,
  así que por cada escena con `narracion` llama a `generate_audio` (`text2speech_v2` variante
  `elevenlabs`, o `seed_audio`, con `voice_type: "element"` y el id del clon), descarga el audio
  a `caso/voz/<episodio>-<escena>.mp3` y lo deja en el borrador. *(Mi decisión: el MCP no se
  puede llamar desde el script de Node que renderiza.)*
- El render acepta **audios de narración ya hechos** por escena, además de Kokoro: si la escena
  trae su archivo, lo usa y no sintetiza. Ese archivo es la caché: no se regenera si el texto no
  cambió.
- Antes de la primera temporada se hace una prueba: tres frases en español chileno con el clon,
  comparando los dos motores. Felipe elige cuál suena más a él.
- **Sin respaldo con Kokoro:** si Higgsfield falla o se acaban los créditos, `/caso` se detiene y
  avisa; no saca un episodio con otra voz. *(Mi decisión: una voz distinta a mitad de temporada
  rompe la idea de que detrás hay una persona.)*
- El costo sale de los créditos de Higgsfield. Se estima con `estimate_audio_cost` antes de
  generar cada temporada y se le muestra a Felipe.
- ~~Los subtítulos siguen apagados por defecto: la narración la dice la voz y cada escena lleva
  su titular.~~ *(Reemplazado por el ajuste: los episodios llevan subtítulos siempre.)*

### Material de pantalla: demo con datos ficticios
- Lo que se ve en pantalla sale de **la app corriendo con datos inventados**, nunca con datos
  reales. *(Decisión de Felipe.)*
- Finflow ya tiene esto: `scripts/demo-video/seed-demo.mjs` crea una usuaria demo con movimientos
  100 % ficticios y solo corre contra Supabase local, y `render.py` arma un video vertical de 20 s
  a partir de capturas. Ya hay un `finflow-demo.mp4` hecho.
- Por cada temporada, el proyecto necesita su «demo»: levantar la app en local con datos
  ficticios y grabar clips cortos de cada momento del arco (el resultado, la pantalla que
  falló y la que funcionó). Los clips entran a `/caso` con `clip`, como escenas `Clip`.
- Lo que no se puede mostrar funcionando, porque ya no existe o porque fue un error, se cuenta
  con lo que haya (capturas viejas revisadas, el código o el chat con la IA) y nunca se recrea
  como si fuera real.
- Revisión de privacidad de cada clip, igual que hoy en `/caso`: nada de nombres, correos,
  bancos ni montos reales.

### Lo que se apaga o cambia
- **Se pausa sin borrar** el planificador: la rutina de la nube del domingo y la tarea local de
  respaldo del lunes. El render horario del Mac sigue, porque `/publicar` lo usa.
- La investigación semanal de la base puede seguir; ya no alimenta piezas.
- Medir sigue igual (bot en GCP, `bucle.json`, dashboard). El lector frío y el juez de hooks del
  planificador dejan de correr con él.
- Se agrega la entrada en `kb-plantilla/_calendario/reglas.json` (`series-proyectos`) con
  `desde` = día del primer episodio, para comparar el antes y el después.

### Cómo se mide el éxito
Se evalúa al terminar **dos temporadas** (unas 4 semanas desde el primer episodio). *(Mis
números, para que los corrijas.)*
- ~~Alcance en 28 días > 1.000 (hoy 50).~~ *(Reemplazado por el ajuste: > 300.)*
- ~~Seguidores nuevos en 28 días > 50 (hoy 6).~~ *(Reemplazado por el ajuste: +15.)*
- Visionado medio > 6 s y retención a 3 s mejor que el histórico.
- Continuidad: las vistas del episodio 2 en adelante llegan al menos a la mitad de las del
  episodio 1 de su temporada.

## Ajuste tras el desafío adversarial (2026-12-18)

Un desafío adversarial al diseño concluyó que, con la audiencia actual (alcance mediano 27,
visionado medio 3,5 s, 1 envío en 33 reels), la serie no puede depender de que alguien haya visto
el episodio anterior ni cerrar con una tarjeta «Sigue la serie» que casi nadie alcanza a ver.
Felipe aprobó estos cambios. La historia aprobada no cambia; cambia cómo se corta en episodios.

- **Episodios autónomos de 20 a 30 s.** Cada uno se entiende sin ver los demás. La puerta mide
  la duración por palabras: de 50 a 90 palabras de narración por episodio.
- **Sin Cta.** Ningún episodio lleva tarjeta de cierre; el render tampoco agrega la que pondría
  por defecto.
- **Loop.** La escena 1 y la última son `Clip`: el final vuelve a lo visual y empalma con el
  inicio.
- **Subtítulos siempre.** Los episodios se queman con subtítulos (la mayoría ve sin sonido).
- **Gancho visual en el primer segundo:** la escena 1 es un `Clip` con el gancho y texto grande
  que se entiende sin audio.
- **Una lección práctica por episodio**, con el pedido a Claude visible en pantalla (por ejemplo
  una escena `Prompt`).
- **Un clip nuevo por episodio:** no se recicla la misma demo; cada episodio graba el suyo en
  local con datos ficticios.
- **Continuidad en el caption, no en el video:** cada caption dice «Episodio N de M», enlaza los
  anteriores y da la fecha del siguiente.
- **Prueba de dos ganchos del episodio 1 con Trial Reels:** Felipe la hace desde la app de
  Instagram (fuera de `/publicar`); hay que verificar que la cuenta tenga Trial Reels disponible.
- **Meta recalibrada:** «funciona» = alcance en 28 días > 300 y +15 seguidores; alcance > 1.000 o
  +50 seguidores = «se escapó».

## Lo que decide quien construya
- Cómo se escribe `temporada.json` y cómo se reparte la historia en episodios dentro de `/caso`.
- La interfaz exacta del motor de voz y de la caché.
- Cómo se programan varios episodios con `/publicar` (uno por uno o en lote).
- Tests: el arco y los guiones se validan offline; la voz se prueba con un doble, sin red.

## Primera temporada: Finflow
- **Proyecto (de Felipe):** Finflow, su gestor de finanzas personales para Chile. Lee los correos
  del banco, categoriza los gastos y muestra el patrimonio. Tiene 277 commits, unas 46
  conversaciones con Claude, una primera versión (`fintrace`) que se rehízo desde cero, un
  sistema de diseño propio y una demo con datos ficticios.
- El arco se arma con `/caso` a partir de las conversaciones. Felipe lo aprueba, como siempre.
- En los episodios no pueden aparecer datos bancarios reales, el nombre del banco ligado a una
  cuenta real ni los socios (por ejemplo «Beneficios»): se cambian por roles.
- **Primer episodio: lunes 2027-01-04.** *(Mi decisión: da dos semanas para crear el clon, conectar
  la voz y extender `/caso` y `/publicar`, y evita lanzar en la semana de fin de año.)*
