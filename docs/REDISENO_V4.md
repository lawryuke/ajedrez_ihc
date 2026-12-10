# IAjedrez v4 — rediseño completo de `IAjedrez_motor.html`

Fecha: 10 de diciembre de 2026. Rama `pareja-luis-rimsky`.

Origen: la evaluación de usabilidad de [FEEDBACK_USABILIDAD.md](FEEDBACK_USABILIDAD.md) (nota 5/10). Se rehízo toda la interfaz, se conservó el motor (Stockfish en el navegador), la importación desde Lichess y Chess.com y el análisis de la partida. Todo el contenido escrito a mano para la partida de ejemplo (Nodo, Cadena y Probar fijos) se eliminó: ahora cada vista funciona con cualquier partida importada.

Capturas: [`docs/capturas_v4/`](capturas_v4/).

## Cómo verlo

```bash
python3 -m http.server 8000      # desde la raíz del repositorio
```

Abrir http://localhost:8000/IAjedrez_motor.html. Debe abrirse desde un servidor (http://): con `file://` el navegador bloquea el motor.

## Estructura de la pantalla

| Zona | Contenido | Para qué tarea |
|---|---|---|
| Izquierda | **Cómo fue la partida**: gráfico de quién iba ganando, con los errores marcados (se pueden pulsar). **Jugadas** en dos columnas (blancas/negras) con `?!`, `?`, `??` y ✓ de revisado. | 1.1 volver al momento de la jugada |
| Centro | Barra de **modo** (tu partida o una línea aparte), tablero con flechas y leyenda, navegación ‹ › y la caja **Probar una idea** (mover piezas o escribir jugadas). | 1.2, 2.2 y 3 |
| Derecha | **Tus errores** (fichas + progreso «Revisaste 1 de 6»), la **revisión** de la jugada en 4 pasos y **Pregúntale a IAjedrez**. | 1.3, 2.1, 2.3 y 3.3 |

Los cuatro pasos de cada jugada: **¿Qué pasó?** · **¿Qué debí jugar?** · **Comparar** · **Cómo sigue**. Solo se ve uno a la vez y el tablero se ajusta a cada uno.

## Problemas del feedback y cómo se resolvieron

| # | Problema (feedback) | Cambio en la v4 | Base |
|---|---|---|---|
| 1 | No se distinguía lo que podía hacer el rival de lo que jugó en la partida. | «¿Qué pasó?» muestra las dos cosas por separado: «el rival podía capturar tu dama con 15... Axb3» y «En tu partida el rival no lo aprovechó: jugó 15... Dd7. Tuviste suerte». Dos flechas con color **y** trazo distintos (rojo discontinuo / gris continuo), que se pueden ocultar una por una. | Nielsen 1 y 2; tarea 1.2.2; Johnson 4.4 |
| 2 | Cadena, Probar y el chat tenían contenido fijo de la jugada 12. | Se eliminaron. Todo se calcula para la jugada elegida: «Comparar» usa candidatas de Stockfish, «Probar» acepta **cualquier jugada legal** desde cualquier posición y el chat responde con datos del motor. | Nielsen 4 (consistencia) |
| 3 | Números del motor («-10.4», «10.3 peones de ventaja»). | Evaluación en palabras desde tu lado: Ganando · Clara ventaja · Algo mejor · Pareja · Algo peor · Clara desventaja · Perdiendo · Te dan mate en N. El número queda en el *tooltip* y en «¿Cómo lo sabe IAjedrez?». | Nielsen 2; Johnson 6.4 y 6.5; *Gulf of Envisioning* (brecha de intencionalidad) |
| 4 | El propósito del jugador iba al final y no cambiaba nada. | «Comparar» empieza con **¿Qué buscabas?** (Atacar / Defender mis piezas / Mejorar una pieza / No lo sé). Cada opción muestra un criterio calculado en el tablero (qué ataca, qué piezas deja en peligro, cuántas casillas gana la pieza) y la conclusión dice cuál cumple ese objetivo sin empeorar la posición. | Tarea 2.1.1 y 2.3.2; *Interactive Reasoning* |
| 5 | Al elegir un error, la explicación quedaba fuera de la pantalla. | La lista de errores son fichas compactas arriba; la explicación empieza inmediatamente debajo. Comprobado a 1366×768. | Nielsen 1; Johnson 3.4 |
| 6 | «¿Qué debí jugar?» cambiaba la jugada vinculada y se perdía el contexto. | El panel queda anclado a la jugada que revisas; el tablero entra en una **línea aparte** con su título («La mejor jugada y cómo sigue») sin tocar la selección. | Johnson 7.2 |
| 7 | Las flechas ‹ › servían para dos cosas sin aviso. | Barra de modo siempre visible: «Tu partida · después de 15. Db3» o, en una línea aparte, su nombre + «tu partida no cambia» + **Volver a la partida (Esc)**. ‹ › muestran «Jugada 29 de 44» o «Paso 1 de 6». | Nielsen 3; *DirectGPT* (reversibilidad) |
| 8 | El chat parecía una IA y respondía texto fijo; Enter no enviaba. | **Pregúntale a IAjedrez** avisa que responde con Stockfish y reglas, no con un modelo de lenguaje. Cada respuesta empieza con «Entendí: …» y un enlace «No era eso». Preguntas sugeridas según la jugada. Enter envía. No cambia de pestaña: ofrece botones («Verlo en el tablero»). | *Gulf of Envisioning*; *What It Wants Me To Say* |
| 9 | Opciones incoherentes en Nodo. | Nodo se reemplazó por el objetivo dentro de «Comparar» (una sola lista de opciones). | Nielsen 4 |
| 10 | En celular los errores quedaban al final. | Orden en celular: tablero → errores y revisión → gráfico y jugadas. | Johnson 3.4 |
| 11 | Etiquetas contradictorias. | Una sola cabecera: «Tú (blancas) vs Rival · Partida de ejemplo» o la fuente importada con el resultado («Perdiste») y un enlace a la partida original. | Nielsen 4 |

## Novedades guiadas por los papers

| Paper | Qué se tomó | Dónde está |
|---|---|---|
| **DirectGPT** (Masson et al., CHI '24): manipulación directa en vez de texto | El tablero es el objeto con el que se trabaja: se mueve cualquier pieza con dos clics (o con teclado) para probar una idea, sin escribir notación. Todo es reversible (Deshacer, Volver a la partida). | Centro; `js/tablero.js` |
| **Bridging the Gulf of Envisioning** (Subramonyam et al., CHI '24): brechas de capacidad, instrucción e intencionalidad | Capacidad: bienvenida con las 3 tareas y preguntas sugeridas. Instrucción: el jugador puede mover piezas o escribir jugadas en español o inglés. Intencionalidad: evaluación en palabras y «Entendí: …». | Bienvenida; chat |
| **Interactive Reasoning** (Pang et al., IUI '26): ver y dirigir el razonamiento | «¿Cómo lo sabe IAjedrez?» lista los pasos del cálculo (evaluación antes/después, línea, material, piezas atacadas). El objetivo del jugador cambia la comparación. «No me convence: probarlo yo» abre la posición para verificarla. | «¿Qué pasó?», «Comparar» |
| **Beyond Code Generation / PAIL** (Zamfirescu-Pereira et al., CHI '25): alternativas para evitar el anclaje; cuidado con la saturación | Tarjetas lado a lado: tu jugada, la mejor de Stockfish, alternativas y tus ideas. Un solo paso visible a la vez; detalles plegados. | «Comparar» |
| **DesignTrace** (Peng et al., CHI '26): ramas que se conservan | Cada idea que pruebas desde la posición de antes se guarda y aparece como tarjeta «Tu idea» en «Comparar» (y en el chat). | «¿Qué debí jugar?», «Comparar» |
| **What It Wants Me To Say** (Liu et al., CHI '23): devolver la pregunta en una frase predecible | «Entendí: quieres comparar 15. Db3 con 15. De2, desde la misma posición.» | Chat |
| **Self-Regulated AI Use Hinders Long-Term Learning** (Poulidis et al.) | «¿Qué debí jugar?» primero invita a buscar la jugada en el tablero y la evalúa; la solución se muestra al pulsar «Mostrar la mejor jugada». | «¿Qué debí jugar?» |
| **Leveraging Rationales** (Das y Chernova, IUI '20) | Las explicaciones nombran conceptos (pieza atacada por otra de menos valor, sin defensa, cambio de piezas, desarrollo, enroque), no solo la mejor jugada. | `js/explicar.js` |

## Archivos

| Archivo | Cambio |
|---|---|
| `IAjedrez_motor.html` | Reescrito: solo estructura; los estilos pasan a `css/iajedrez.css`. |
| `css/iajedrez.css` | Nuevo. Paleta del grupo con colores por significado (verde bien, rojo error/amenaza, ámbar suerte/imprecisión, violeta tus ideas). |
| `js/app.js` | Reescrito: estado, cuatro pasos, líneas aparte, chat con intenciones. |
| `js/tablero.js` | Nuevo: tablero interactivo, flechas con trazo propio, leyenda, foco con teclado. |
| `js/explicar.js` | Reescrito: evaluación en palabras y conceptos calculados con chess.js. |
| `js/comparar.js` | Candidatas con su respuesta, evaluación de posiciones nuevas, sin depender de la interfaz. |
| `js/analisis.js` | Entrega también las evaluaciones (gráfico) y la línea de la mejor jugada. |
| `js/revisar.js` | Eliminado (su función está en `app.js`). |
| `js/partida.js`, `js/motor.js`, `js/importar.js` | Sin cambios. |

## Verificación realizada

Chromium sin cabeza (Playwright), servidor local en el puerto 8000, partida de ejemplo, sin errores de JavaScript:

- Análisis completo desde cero y desde la caché del navegador.
- Tarea 1 en 15. Db3: amenaza y jugada real con flechas, «En tu partida el rival no lo aprovechó».
- Tarea 2: intento 15. De2 evaluado («Mejor que la que jugaste, pero hay algo mejor»), revelar 15. Ae3, comparar con objetivo «Atacar» («15. Ae3 cumple tu objetivo… y deja la posición Pareja»).
- Tarea 3: escribir `h3 d5 exd5 Cxd5`, recorrerla y comprobar «Ganar material» (✓).
- Chat: comparar con De2, «¿por qué el rival no me comió la dama?», notación de Cxd5, declarar el objetivo y una pregunta fuera de alcance.
- Teclado: elegir y mover piezas con Tab y Enter; ← → y Esc.
- Pantallas 1440×900, 1366×768 y 390×844; diálogo de importación.

## Límites conocidos

- El chat reconoce un conjunto de intenciones (por qué, mejor jugada, y si jugaba…, rival, cómo sigue, notación, objetivo, probar jugadas, peor error). No es un modelo de lenguaje y lo dice.
- Stockfish analiza a profundidad 12: en la apertura y en posiciones muy tácticas puede variar algunas décimas entre ejecuciones.
- Los conceptos son reglas simples sobre el tablero (piezas atacadas, defensas, cambios, desarrollo). No detectan clavadas ni ideas posicionales: en esos casos la explicación se limita a la línea del motor.
- No se ha probado con usuarios reales. Esa es la evaluación que falta.
