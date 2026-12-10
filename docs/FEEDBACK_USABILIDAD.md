# Feedback de usabilidad — `IAjedrez_motor.html`

Fecha: 10 de diciembre de 2026. Rama `pareja-luis-rimsky`, commit `cf7617d`.

**Método.** Recorrido simulado como el usuario objetivo del análisis de usuarios: jugador aficionado semi intermedio (18–30 años) que revisa su partida terminada para aprender. Se hicieron las tres tareas del análisis jerárquico sobre la partida de ejemplo (error elegido: `15. Db3 ??`). Pantallas probadas: 1440×900, 1366×768 y 390×844 (celular), con Chromium y Playwright. No hubo errores de JavaScript en la consola.

**Límite.** Es una evaluación de un experto que simula al usuario, con las heurísticas de Nielsen y las guías de Johnson. No reemplaza una prueba con participantes reales.

## Nota general: 5/10

| Tarea | Nota | Motivo |
|---|---|---|
| 1. Revisar si fue error | 7/10 | Es lo mejor de la interfaz: flechas, una frase clara y errores priorizados. Pero hace creer que el rival capturó la dama cuando en la partida jugó 15... Dd7, y falla en lo básico de esta tarea: mostrar lo que pasó. |
| 2. Comparar con otra | 4/10 | La comparación existe, pero se apoya en números (`-10.4`, `+0.0`) que un aficionado no entiende. El propósito del jugador va al final y no influye en nada. No hay vista lado a lado. |
| 3. Probar una idea | 2/10 | Con la partida propia no se puede hacer: Probar siempre abre la jugada 12 con dos movimientos fijos, y Cadena habla de otra cosa. |

**Lo que más baja la nota:**

- **Inconsistencia.** La mitad de la interfaz responde a la jugada elegida y la otra mitad muestra texto fijo de ejemplo. Un usuario real lo nota en dos minutos y deja de confiar. Pesa mucho en una herramienta cuyo valor es no alucinar.
- **El chat promete más de lo que da.** Parece una IA, pero contesta con texto fijo que no tiene relación con la pregunta. El usuario objetivo viene de ChatGPT.
- **Densidad.** Cuatro pestañas, una tabla, un panel con cinco preguntas, un chat y una leyenda, todo a la vez. A 1366×768 la respuesta queda fuera de la pantalla. Va contra la guía de memoria de 3 a 5 elementos (Johnson 7.1) que el propio rediseño cita.

**Lo que evita que baje más:** la idea central es correcta y está bien ejecutada en su mejor parte (errores primero, flechas en vez de notación, preguntas como botones sacadas de las entrevistas). El análisis con Stockfish es real y funciona en cualquier partida importada, y lo visual está cuidado.

**Para llegar a 8:** corregir los problemas 1, 2 y 3 de la tabla de abajo.

## Recorrido por tarea

### Tarea 1. Revisar una jugada propia para saber si fue un error

Al hacer clic en `15. Db3 ??`, el tablero muestra la jugada con una flecha y otra flecha con el alfil rival capturando la dama. La frase «Tu dama queda expuesta: 15... Axb3 la captura» se entiende de inmediato. Ver la jugada en el tablero en vez de leer notación responde a la dificultad que mostraron los entrevistados.

**Problema:** en la partida el rival **no** capturó, jugó `15... Dd7`. En ninguna parte se dice que eso es lo que el rival *podía* hacer y no lo que *hizo*. El paso 1.2.2 (reproducir la respuesta real del rival) no está. Se preguntó en el chat «¿por qué el rival no me comió la dama?» y la respuesta no tenía relación: «el recurso de las negras es ...d5 para presionar el centro».

### Tarea 2. Comparar la jugada propia con otra posible

«¿Y si jugaba otra?» muestra `Tu jugada: 15. Db3 · -10.4 | 15. Ae3 · +0.0 | 15. De2 · -0.4 | 15. a4 · -0.5`.

- El usuario no entiende qué significa «-10.4».
- El análisis de tareas pone primero el propósito (2.1.1, «qué quería conseguir»). En la interfaz, «¿Qué buscabas?» aparece al final, es opcional y no cambia la comparación.
- No hay una vista lado a lado de lo que consigue cada jugada (2.3). El usuario tiene que tocar chips y acordarse del resultado, lo que le carga la memoria.

### Tarea 3. Comprobar una idea en el tablero

La pestaña Probar siempre lleva a la jugada 12 y solo permite `d3→d4` o `h2→h3`, aunque se esté revisando 15. Db3. La pestaña Cadena también habla de «...d5». «Ver cómo sigue» sí sirve: muestra la línea del motor y se recorre con ‹ ›. Pero esas flechas están debajo del tablero, lejos de la lista, y son las mismas que recorren la partida. No queda claro si se está en la partida o en la línea del motor.

## Problemas ordenados por gravedad

| # | Problema | Principio que no se cumple | Propuesta |
|---|---|---|---|
| 1 | No se distingue la mejor respuesta del rival según el motor de lo que realmente jugó en la partida. | Nielsen 1 (visibilidad del estado) y 2 (coincidir con el mundo real); tarea 1.2.2 | Agregar: «En tu partida el rival jugó 15... Dd7 y no aprovechó». Usar dos flechas con trazos distintos. |
| 2 | Cadena, Probar y las respuestas del chat son fijas (jugada 12, ...d5), sin importar la jugada elegida. | Nielsen 4 (consistencia); Johnson 1.3 | Atar Probar a la posición seleccionada, permitir cualquier jugada legal (chess.js ya está cargado) y evaluarla con Stockfish. Si una vista no aplica, ocultarla. |
| 3 | Jerga técnica: «10.3 peones de ventaja», «-0.4», «R1», «Línea del motor». | Nielsen 2; Johnson 6.4 y 6.5 | Decirlo en palabras («Pierdes la dama», «La posición seguía pareja», «Quedas perdido»); el número, como detalle secundario. |
| 4 | En la comparación, el propósito va al final y no influye en el resultado. | Tarea 2.1.1; Johnson 1.3 | Preguntar primero «¿Qué buscabas?» y comentar las candidatas según esa respuesta. |
| 5 | A 1366×768, al elegir un error la explicación queda fuera de la pantalla, debajo de la tabla. | Nielsen 1; Johnson 3.4 | Mostrar el detalle arriba, o contraer la tabla dejando solo la fila elegida. |
| 6 | «¿Qué debí jugar?» mueve el tablero y la consulta cambia a «Vinculada a 14... Axd5», así que se pierde el contexto de 15. Db3. | Johnson 7.2 | Mantener «Revisando 15. Db3» fijo y mostrar «posición antes de tu jugada» como estado secundario. |
| 7 | Las flechas ‹ › recorren a veces la partida y a veces la línea del motor. | Nielsen 3 (control del usuario); modos ambiguos | Poner controles propios dentro del panel de la línea y un botón visible «Volver a la partida». |
| 8 | El chat parece una IA real, pero responde con texto fijo y cambia de pestaña sin avisar. Enter no envía el mensaje. | Nielsen 2 y 4; convención de los chats | Avisar antes de escribir que las respuestas son predefinidas, no cambiar de pestaña, y hacer que Enter envíe. |
| 9 | En Nodo, «¿Qué hizo el rival con 15... Dd7?» ofrece opciones que no corresponden. Las opciones de «¿Qué buscabas?» se repiten con otras palabras («Atacar» frente a «Atacar una pieza»). | Nielsen 4 | Unificar las opciones y agregar «Ninguna / no lo aprovechó». |
| 10 | En celular, la tabla de errores queda debajo de toda la lista de jugadas. | Johnson 3.4 | Poner pestañas «Errores / Jugadas» bajo el tablero. |
| 11 | Etiquetas contradictorias: «Importada de Lichess · ejemplo» y «Partida de ejemplo». | Nielsen 4 | Usar una sola etiqueta. |

## Lo que funciona bien (conservar)

- **Errores primero**, con símbolo y color a la vez (`?!`, `?`, `??`), sin depender solo del color (Johnson 4.4 y 5.2).
- **Las flechas en el tablero** con leyenda resuelven la dificultad de seguir notación algebraica.
- **«¿Qué pasó?» en una frase**, y el detalle solo cuando se pide (Johnson 6.6).
- **Las preguntas son botones** que reflejan lo que los entrevistados preguntaban.
- **El progreso está a la vista**: «Revisados 1 de 6», la marca ✓ y «Siguiente error →» (Johnson 8.2 y 8.5).
- **El estado del motor está siempre visible** en la parte de arriba («Analizando… 23 de 44»).

---

# Reevaluación después del rediseño v4 (10 dic. 2026)

Se repitió el mismo recorrido (mismo usuario simulado, mismas tres tareas y la misma partida) sobre la versión rediseñada. Detalle de los cambios en [REDISENO_V4.md](REDISENO_V4.md); capturas en [`capturas_v4/`](capturas_v4/).

## Nota general: 8.5/10 (antes 5/10)

| Tarea | Antes | Ahora | Qué cambió |
|---|---|---|---|
| 1. Revisar si fue error | 7 | 9 | Separa lo que podía hacer el rival («podía capturar tu dama con 15... Axb3») de lo que hizo en la partida («no lo aprovechó: jugó 15... Dd7»), con dos flechas distintas. Explica por qué en palabras: «Tu dama de b3 queda atacada por el alfil de d5, una pieza de menos valor». «¿Cómo lo sabe IAjedrez?» muestra el cálculo. |
| 2. Comparar con otra | 4 | 8.5 | Primero se pregunta el objetivo; las opciones se comparan lado a lado con criterios del tablero y evaluaciones en palabras. El jugador puede probar su propia idea antes de ver la respuesta. |
| 3. Probar una idea | 2 | 8.5 | Cualquier jugada legal en cualquier posición (con clics, teclado o escrita en español o inglés), en una línea aparte que no cambia la partida. Se puede marcar qué se espera («Ganar material», «Atacar dos piezas a la vez»…) y el sistema lo comprueba. |

De los 11 problemas de la tabla anterior, los 11 se corrigieron.

## Por qué todavía no es 10

- **No hay prueba con usuarios.** Esta nota es una inspección experta simulada; el siguiente paso es medir con 3–5 jugadores reales el éxito, el tiempo y los errores en las tres tareas.
- **El chat es acotado.** Entiende las preguntas frecuentes de las entrevistas y lo dice con honestidad, pero no conversa libremente. Integrar un modelo de lenguaje que solo redacte a partir de los datos del motor lo cerraría sin perder la verificación.
- **Las explicaciones conceptuales son reglas simples.** Detectan piezas atacadas, sin defensa, cambios, desarrollo y enroque; no clavadas, debilidades de peones ni planes. En errores posicionales la explicación se queda en «tu posición empeora» y la línea del motor.
- **La primera carga tarda.** El análisis completo de una partida de 44 jugadas toma unos 40 segundos (luego queda guardado). Mientras tanto la pantalla explica qué se puede hacer y se puede navegar.
- **Columna derecha densa a 1366 px.** Cabe, pero con poco aire; en pantallas pequeñas hay que desplazarse dentro del panel.
