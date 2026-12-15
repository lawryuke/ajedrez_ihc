# Análisis de los mapas de calor — versión anterior (pruebas del 14-dic, 5 usuarios)

> **Para verlo todo junto:** descarga esta carpeta y abre `index.html` (doble clic). Ahí eliges usuario, tarea y mapa de calor o recorrido, con tiempos, evolución cada 5 s, análisis y clips.

**Interfaz que se expone hoy (martes): la versión anterior, `IAjedrez_motor.html`.** Las mejoras propuestas al final salen de estas pruebas; ya están hechas en la versión fácil, que se muestra el jueves (punto 8).

Partida de ejemplo de 9 jugadas. Las tareas trabajan sobre el error **dama a b3 (jugada 8)**.

**Carpetas**
- `U1/` … `U5/`: un usuario por carpeta: `tareaN_calor.png`, `tareaN_recorrido.png`, `tiempos.csv`, `metricas.csv`, `tramos.csv` y, en U4 y U5, `clip_rostro.mp4`.
- `disenador/`: la sesión del diseñador (referencia del punto 3, no es usuario).
- `grupo/`: mapas de grupo por tarea.
- `datos/`: los tres CSV con todos juntos.

**Cómo leer cada mapa:** el calor de toda la tarea se dibuja sobre la **pantalla en la que la persona pasó más tiempo**.
Azul = poco tiempo mirando; verde → rojo = mucho tiempo.

**Camino esperado por el diseñador** (zonas que deberían mirarse, en orden):

| Tarea | Camino esperado | Tiempo esperado |
|---|---|---|
| T1 · Revisar un error | Lista de errores → Explicación → Tablero | 60 s |
| T2 · Comparar jugadas | Pestañas → Explicación → Tablero | 80 s |
| T3 · Probar una idea | Pestañas → Tablero → Explicación | 50 s |

**Usuarios** (códigos nuevos, porque en los archivos se repiten P01 y P02):

| Código | Prueba de | Precisión de la cámara | Clip del rostro | ¿Fiable? |
|---|---|---|---|---|
| U1 | Rimsky | 64 px | — | Sí |
| U2 | Rimsky | 308 px | — | Solo los tiempos; el mapa es borroso |
| U3 | Rimsky | 69 px | — | Sí |
| U4 | Luis | 124 px | `U4/clip_rostro.mp4` | Sí (zona aproximada) |
| U5 | Luis | 151 px | `U5/clip_rostro.mp4` | Sí (zona aproximada) |

Se descartó un ensayo con ratón de 0,9 s. La sesión del diseñador está en `disenador/` y va al punto 3.

---

## Resumen de los 5 usuarios

**Tiempo en segundos (esperado entre paréntesis)**

| Usuario | T1 (60) | T2 (80) | T3 (50) |
|---|---|---|---|
| U1 | 22,8 | 70,6 | 9,6 · no la hizo (0 clics) |
| U2 | 73,1 | **150,9** | **103,4** |
| U3 | 78,7 | 60,7 | 75,8 |
| U4 | **138,7** | 39,2 | 14,3 · no la hizo (0 clics) |
| U5 | **138,9** | 75,5 | **196,7** |
| **Promedio** | **90,4** | **79,4** | **80,0** |

**Facilidad declarada (1 = muy difícil, 7 = muy fácil)**

| Usuario | T1 | T2 | T3 |
|---|---|---|---|
| U1 | 4 | 6 | 6 |
| U2 | 4 | 7 | 4 |
| U3 | 5 | 3 | 2 |
| U4 | 4 | 5 | 5 |
| U5 | 4 | 6 | 5 |
| **Promedio** | **4,2** | **5,4** | **4,4** |

- **T1** se pasa del tiempo esperado en promedio (90 s frente a 60 s).
- **T2** queda en tiempo en promedio, pero con mucha diferencia entre usuarios (39 a 151 s).
- **T3** es la más lenta (80 s frente a 50 s), y 2 de 5 no la hicieron.

---

## U1 (64 px)

| Tarea | Qué miró primero → después | Dónde estuvo más tiempo |
|---|---|---|
| T1 | barra de arriba → jugadas → leyenda → tablero → errores → explicación | lista de jugadas 30 %, tablero 17 % |
| T2 | tablero → jugadas → barra → explicación → errores → pestañas (54 s) | tablero 45 %, errores 10 % |
| T3 | barra → jugadas → tablero → explicación | consigna 35 %, tablero 21 % |

- **T1:** el punto más caliente es la **lista de jugadas (jugada 5)**, no la lista de errores ni la explicación. Leyó la explicación al final y muy poco (3 %).
- **T2:** sí llegó a dama a b3 y entró a probar. Las **pestañas** las vio recién a los 54 s.
- **T3:** 9,6 s y **sin clics**: nunca entró a probar una idea. Leyó la consigna (35 %) y no supo por dónde empezar.

## U2 (308 px: mapa poco preciso)

| Tarea | Qué miró primero → después | Dónde estuvo más tiempo |
|---|---|---|
| T1 | tablero → barra → errores (18 s) → jugadas → explicación (56 s) → pestañas | tablero 65 % |
| T2 | tablero → respuestas → pestañas → explicación → errores | tablero 38 %, explicación 17 % |
| T3 | explicación → tablero → jugadas → pestañas (49 s) | tablero 53 %, explicación 14 % |

- **T1:** intentó mover piezas en el tablero y la app le respondió «Aquí le toca al rival…». La explicación la leyó recién a los 56 s.
- **T2:** casi el **doble** del tiempo, sobre **alfil a d5 (error equivocado)**. Probó peón a d3 y caballo a e5 y nunca tocó «Mostrar la mejor jugada».
- **T3:** también sobre **alfil a d5**. Tardó el doble de lo esperado.
- Puso **7 de facilidad** en la T2: **creyó que lo hizo bien**.

## U3 (69 px)

| Tarea | Qué miró primero → después | Dónde estuvo más tiempo |
|---|---|---|
| T1 | tablero → explicación → jugadas → gráfica → leyenda → pestañas → errores (68 s) | tablero 31 %, explicación 29 % |
| T2 | jugadas → gráfica → tablero → explicación → pestañas → errores | **explicación 61 %**, pestañas 13 % |
| T3 | errores → tablero → explicación → jugadas → leyenda → pestañas | **explicación 51 %**, tablero 24 % |

- **T1:** sí estuvo en dama a b3. Miró la flecha de la amenaza (alfil de d5 a b3), el título y la gráfica. La lista de errores la miró recién a los 68 s.
- **T2:** la mirada se concentra en la pestaña «¿Qué debí jugar?» y en «¿Encuentras algo mejor…?». No apretó «Mostrar la mejor jugada». Facilidad 3.
- **T3:** la pantalla más vista es **dama a b7 (jugada 9)**, otro error. Leyó en vez de mover piezas. Facilidad 2.

## U4 (124 px, con clip)

| Tarea | Qué miró primero → después | Dónde estuvo más tiempo |
|---|---|---|
| T1 | explicación → pestañas → tablero → jugadas → barra → respuestas → gráfica → errores (59 s) | **tablero 52 %**, explicación 3 % |
| T2 | barra → tablero → errores → respuestas → explicación → pestañas (35 s) | **tablero 61 %**, explicación 5 % |
| T3 | tablero → explicación → errores | **tablero 84 %** |

- **T1:** la más larga del grupo (139 s), sobre **alfil a d5**. El calor está en el tablero alrededor de la flecha naranja (la amenaza de la dama) y en las etiquetas «Rival / Le toca». Casi no leyó la explicación (3 %).
- **T2:** se quedó en **alfil a d5 (error equivocado)** e intentó mover piezas en el tablero; la app le respondió «Aquí le toca al rival… entra a ¿Qué debí jugar?». **Nunca abrió «¿Qué debí jugar?» ni «Comparar».**
- **T3:** 14 s y **0 clics**: no la hizo. Miró solo el tablero (84 %).

## U5 (151 px, con clip)

| Tarea | Qué miró primero → después | Dónde estuvo más tiempo |
|---|---|---|
| T1 | tablero → barra → navegación ‹ › → explicación → pestañas → … → errores (46 s) | **tablero 52 %**, navegación 9 %, jugadas 9 % |
| T2 | tablero → barra → explicación → pestañas → leyenda → errores | **explicación 45 %**, tablero 31 % |
| T3 | explicación → tablero → barra → pestañas → errores | explicación 31 %, tablero 29 % |

- **T1:** el calor está **abajo**: en los botones ‹ › y en el aviso «Aquí le toca al rival…». Intentó mover piezas y se movió con las flechas (45 clics). 139 s.
- **T2:** sobre **alfil a d5 (error equivocado)**. Abrió «¿Qué debí jugar?» y miró la mejor jugada (torre a e1), sus motivos y **la fila de jugadas futuras «Cómo seguiría»**. Comentario: *«muchas flechas en el tablero»*.
- **T3:** sí partió de la posición correcta (antes de dama a b3) y probó 6 jugadas con Deshacer, pero tardó **197 s (4 veces lo esperado)**. El punto rojo está en el **texto de la explicación**. Comentario: *«estaba esperando feedback del agente en texto natural»*.

---

## Mapas de grupo

- `grupo/U1_U2_tareaN_calor.png`: U1 + U2 (+ el ensayo con ratón, que pesa muy poco).
- `grupo/U4_U5_disenador_tareaN_calor.png`: U4 + U5 + **el diseñador**. Si se muestra, aclarar que lo incluye.

Lo que se repite en los dos grupos:
- **T1:** el calor está en el **tablero** y en la **lista de jugadas**; la lista de errores y la explicación quedan casi frías.
- **T2:** el calor se reparte por el tablero; el panel de «¿Qué debí jugar?» casi no se mira, salvo U3 y U5.
- **T3:** el calor está en el aviso de la barra de arriba o en el texto, no en mover piezas.

## Conclusiones y mejoras propuestas (lo que se dice en la expo)

1. **Error equivocado: 4 de 5** usuarios hicieron la T2 o la T3 sobre otro error (U2, U3, U4, U5).
   → *Mejora propuesta:* la tarea 1 hace elegir el error, y las tareas 2 y 3 empiezan en ese mismo error.
2. **La lista de errores casi no se mira:** en la T1, **5 de 5** le dedicaron entre 0 y 4 % del tiempo y la miraron tarde (entre 15 y 68 s). El camino esperado empezaba ahí.
   → *Mejora propuesta:* marca «?» en la casilla del error, sobre el tablero, que es donde sí miran.
3. **Todos miran el tablero primero, y 3 de 5 quisieron mover piezas ahí mismo** (U2, U4 y U5 recibieron «Aquí le toca al rival…»).
   → *Mejora propuesta:* al tocar el tablero se ofrece «¿Quieres probar una jugada desde aquí?».
4. **Las pestañas se encuentran tarde** (U1 a los 54 s, U4 a los 35 s, U2 a los 49 s), y U4 nunca abrió «¿Qué debí jugar?».
   → *Mejora propuesta:* un solo botón azul «Siguiente» que guía los pasos.
5. **La T3 es la más débil:** U1 y U4 no la hicieron (0 clics), U2 y U3 la hicieron sobre otro error y U5 tardó 4 veces lo esperado.
   → *Mejora propuesta:* «probar una idea» se ofrece al tocar el tablero y el marco cambia de color mientras se prueba.
6. **Demasiada información:** U5 miró la fila de jugadas futuras y se quejó de «muchas flechas»; U3 leyó 51-61 % del tiempo y aun así le pareció difícil; U5 esperaba texto natural.
   → *Mejora propuesta:* máximo 2 flechas, valoración en frases, y «¿Qué debí jugar?» muestra varias opciones sin jugadas futuras.
7. **Facilidad declarada ≠ desempeño:** U2 puso 7 en la T2 con el doble del tiempo y sobre el error equivocado. Por eso se miden tiempo y mirada, no solo la opinión.

**Límites que hay que decir:** la cámara web es aproximada (indica la zona, no la palabra). U2 calibró con 308 px y su mapa es solo orientativo; U4 y U5, con 124-151 px, indican la zona. Mirar no es entender: por eso se cruza con el tiempo, los clics y la facilidad.
