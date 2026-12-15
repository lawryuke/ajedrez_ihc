# Rastreo ocular (eye tracking): teoría breve

Para medir qué tan rápido el usuario capta la idea o lo que propone la interfaz de IAjedrez.

## Qué es

Es una técnica que registra **dónde mira el usuario, en qué orden y por cuánto tiempo**, normalmente con una cámara infrarroja que sigue la pupila. Se apoya en la **hipótesis ojo-mente** (Just y Carpenter, 1980): lo que una persona está mirando suele ser lo que está procesando en ese momento.

## Qué registra

- **Fijaciones:** momentos en que el ojo se queda quieto, típicamente entre 200 y 300 ms. Mientras el ojo está fijo, la persona toma información.
- **Sacadas:** saltos rápidos entre una fijación y otra. Durante una sacada casi no se percibe nada.
- **Recorrido visual (*scanpath*):** la secuencia completa de fijaciones y sacadas, es decir, el camino que siguió la mirada.

## Métricas para saber qué tan rápido se capta la idea

Se definen **áreas de interés (AOI)** en la pantalla y se mide sobre cada una:

| Métrica | Qué indica |
|---|---|
| **Tiempo hasta la primera fijación** | Qué tan rápido se *encuentra* un elemento. Cuanto menor, más visible. |
| **Número de fijaciones antes de encontrarlo** | Cuánto tuvo que buscar el usuario. Muchas fijaciones indican una búsqueda costosa. |
| **Duración media de fijación** | Esfuerzo de procesamiento. Fijaciones largas sugieren que algo cuesta entender, o que interesa mucho. |
| **Tiempo de permanencia (*dwell time*)** | Tiempo total dentro de un área. |
| **Revisitas** | Volver muchas veces a un área puede indicar confusión o comparación. |
| **Orden del recorrido** | Si el usuario sigue el camino que el diseño propone (por ejemplo error → explicación → tablero) o se pierde. |
| **Tamaño de la pupila** | Carga mental (se dilata con el esfuerzo), aunque la luz de la pantalla la altera. |

## Cómo se presentan los resultados

- **Mapas de calor:** las zonas más miradas se ven en rojo y las ignoradas en frío.
- **Gráficos de recorrido:** círculos numerados en el orden en que se miró, con un tamaño proporcional a la duración.
- **Patrones conocidos:** lectura en «F» en páginas con mucho texto y en «Z» en diseños simples. Sirven para ubicar lo importante donde la mirada cae primero.

## Cómo aplicarlo a IAjedrez

1. **Definir las AOI:** fichas de errores, texto de «¿Qué pasó?», flechas del tablero, leyenda, «Volver a la partida» y caja del chat.
2. **Prueba de los 5 segundos:** mostrar la pantalla 5 s y preguntar «¿Qué hace esta herramienta?» y «¿Dónde está tu peor error?». Mide si la propuesta se capta de inmediato.
3. **Tareas del análisis de tareas:** «Encuentra por qué la jugada 8 (dama a b3) fue un error», «Compara con otra jugada». Medir el tiempo hasta la primera fijación en la explicación y en la flecha de amenaza, y si la mirada va del texto al tablero (señal de que el texto y la flecha se apoyan entre sí).
4. **Comparar versiones:** por ejemplo la v3 con la v4, o con texto y sin flechas. Menos fijaciones para encontrar lo mismo indica un mejor diseño.

## Herramientas

- **Con hardware:** rastreadores como Tobii o Gazepoint, que son precisos pero caros.
- **Con la cámara web:** **WebGazer.js**, una librería de JavaScript gratuita que funciona en el navegador. Es menos precisa (tiene un error del orden de un par de centímetros en pantalla), pero alcanza para áreas grandes como las de IAjedrez.

## Límites

- **Mirar no es entender.** Una fijación larga puede ser interés o confusión. Por eso se combina con preguntas de comprensión, con pensar en voz alta (*think-aloud*) o con una entrevista posterior mientras el usuario ve su propio recorrido.
- **Se necesita calibrar** antes de cada sesión y controlar la luz y la postura.
- **La muestra suele ser pequeña:** entre 5 y 10 participantes bastan para detectar problemas de diseño, pero no para sacar conclusiones estadísticas fuertes.

## Referencia

- Just, M. A. y Carpenter, P. A. (1980). A theory of reading: From eye fixations to comprehension. *Psychological Review*, 87(4), 329–354.

---

# Implementación en IAjedrez

El módulo está en `js/rastreo.js` y se carga desde `IAjedrez_motor.html`. **Solo se activa con un parámetro en la URL**; sin él, la interfaz no cambia.

También se carga desde `IAjedrez_facil.html` (versión fácil), con los mismos parámetros. Sus sesiones se guardan aparte (`iaj-rastreo-sesiones-v2-facil`), y suma dos áreas propias: «Jugadores y reloj» y «Barra de evaluación». El botón «Siguiente» cuenta como «Pestañas / pasos».

| URL | Modo |
|---|---|
| `http://localhost:8780/IAjedrez_motor.html?rastreo` | Cámara web con [WebGazer.js](https://webgazer.cs.brown.edu/) 3.4.0 (se descarga del CDN al empezar). |
| `http://localhost:8780/IAjedrez_motor.html?rastreo=raton` | Simulación: el ratón hace de mirada. Sirve para ensayar el procedimiento sin cámara. |
| `http://localhost:8780/IAjedrez_motor.html?rastreo=prueba` | **Prueba de cámara** (no graba): video, si se detecta la cara, avisos de distancia y centrado, punto de mirada en vivo con su área y frecuencia; permite calibrar y medir la precisión. Úsala antes de cada sesión real. |

**Bibliotecas** (se descargan del CDN al empezar, así que hace falta internet): WebGazer.js (mirada), [simpleheat](https://github.com/mourner/simpleheat) 1.0.0 (mapa de calor, BSD-2) y [modern-screenshot](https://github.com/qq15725/modern-screenshot) 4.7.0 (imagen de la pantalla, MIT). El recorrido numerado, los tiempos y la detección de fijaciones son código propio.

En estos modos todos revisan la **partida de ejemplo** y no se guarda la revisión. La partida importada no se borra: vuelve al abrir la app sin `?rastreo`.

## Procedimiento de una sesión

1. **Consentimiento:** código anónimo del participante (P01, P02…) y casilla de aceptación. El video se procesa en el navegador y no se envía; solo se guardan coordenadas. Con una segunda casilla, opcional, la persona puede aceptar que se guarde un clip de 5 segundos de la cámara, sin sonido, al empezar la primera tarea. Queda en el navegador y se descarga desde los resultados. No debe subirse al repositorio, que es público.
2. **Calibración (modo cámara):** 13 puntos, de uno en uno. El participante hace un clic en cada punto y lo sigue mirando hasta que aparece el siguiente (unos 2 s). El video de la cámara se puede arrastrar y achicar, y se oculta al empezar.
3. **Validación:** mira 5 puntos nuevos, sin hacer clic, sobre las zonas que importan (tablero, panel y lista). Se calcula el error medio en píxeles. Si es mayor de 220 px se recomienda recalibrar. Después, esos 5 puntos también se usan para aprender.
4. **Tareas.** Una barra arriba muestra la consigna, el tiempo y el botón «Terminé»:
   - **T1 · Revisar un error:** por qué la jugada 8 (dama a b3) fue un error y qué hizo el rival.
   - **T2 · Comparar jugadas:** comparar la jugada 8 (dama a b3) con otra jugada.
   - **T3 · Probar una idea:** probar una idea propia en el tablero.

   Cada tarea empieza con la app en su estado inicial, igual para todos. Los tiempos y caminos esperados están en `TAREAS`, al inicio de `js/rastreo.js` (los tiempos son provisionales hasta que el equipo haga las tareas y se mida).
5. **Después de cada tarea:** pregunta de facilidad SEQ (1 muy difícil – 7 muy fácil) y un comentario opcional.
6. **Resultados:** al terminar se preparan las imágenes de las pantallas (unos 15 s) y se muestran los resultados, que quedan guardados en el navegador. «Nuevo participante» deja todo listo para la siguiente persona.

## Cómo se estima la mirada

WebGazer.js pone la cámara y la detección de la cara. El punto de la mirada lo calcula `js/mirada.js`, código propio, porque el cálculo de WebGazer aprende de cada movimiento del ratón, guarda solo 50 clics (los de las tareas van borrando la calibración) y ajusta 120 valores con 45 ejemplos.

- **Rasgos:** centro del iris (el detector de la cara lo ubica, aunque WebGazer lo trae apagado), recorte de cada ojo, apertura de los párpados y giro de la cabeza. No se usa en qué parte de la imagen está la cara, porque si la persona se acomoda después de calibrar eso descuadra el resultado.
- **Modelo:** regresión ridge. Prueba varias combinaciones de rasgos y se queda, para cada eje, con la que menos falla en puntos que no usó para aprender. Al recalibrar, los ejemplos anteriores se suman si ayudan.
- **Solo aprende de la calibración y la comprobación**, nunca del ratón ni de los clics de las tareas. Los parpadeos se descartan.

Comprobado con una cara dibujada cuyos ojos seguían los puntos: entre 33 y 46 px, también al mover la cara después de calibrar. Es una prueba simulada y la cara dibujada no gira la cabeza: con una persona el error es mayor.

## Qué se calcula

- **Muestreo** a 30 Hz. En modo cámara, si no se detecta la cara durante más de 0,5 s, no se registran muestras.
- **Fijaciones** con el algoritmo **I-DT** (dispersión + duración mínima): 120 px y 150 ms con cámara, 50 px y 120 ms con ratón. Cada fijación se asigna al área donde cae la mayoría de sus muestras.
- **Por cada área de interés:** tiempo hasta la primera fijación, número de fijaciones antes de llegar a ella, número de fijaciones, permanencia total y visitas. Las áreas que la tarea necesita se marcan con ★ y aparecen aunque no se hayan mirado («no la miró»).
- **Tiempo:** real contra esperado.
- **Tiempo por subtarea:** cada subtarea termina con una acción (elegir el error, abrir una pestaña, tocar una jugada, mover una pieza) y la última con «Terminé». Suman el tiempo de la tarea. Las que solo consisten en leer o mirar se miden juntas.
- **Camino:** áreas esperadas que miró en orden (✓), fuera de orden (↕) o que no miró (✗), y las que miró de más.
- **Evolución temporal:** tramos de 5 s con lo que miró y los clics que hizo, en orden.
- **Pantallas:** cada pestaña, jugada o desplazamiento del panel se guarda aparte; si cambia la pantalla, empieza otra fijación.
- **Grupo** (desde dos sesiones): tiempo de cada participante, promedio, cuántos terminaron a tiempo, cuántos miraron cada área del camino y mapa de calor por tarea. Cada persona pesa lo mismo en el mapa.

## Áreas de interés

Se obtienen de la página en vivo, así que siguen a la interfaz aunque cambie de tamaño. Valen para la versión actual y para el rediseño v4, porque cada área acepta los selectores de las dos:

Pestañas o pasos · Explicación · Lista de errores · Leyenda de flechas · Navegación · Barra sobre el tablero · Consulta o chat · Probar una idea · Tablero · Lista de jugadas · Gráfico de la partida · Resto del panel · Estado del motor.

Si una mirada cae en dos áreas, cuenta para la más específica (por ejemplo, Explicación antes que Resto del panel).

## Visualizaciones y exportación

- **Mapa de calor** y **recorrido numerado** sobre la imagen de la pantalla que vio la persona. Se puede elegir toda la tarea (sobre la pantalla más vista) o cada pantalla por separado. La barra con el texto de la tarea no entra en los mapas.
- **Descargar todos los mapas (PNG):** por participante y tarea, más los del grupo.
- **Exportar tiempos (CSV)**, métricas por área (CSV) y tramos (CSV).
- **Copia de todo (JSON):** sesiones, muestras e imágenes. Conviene guardarla después de cada participante.
- Desde la barra «Rastreo ocular · Abrir» se vuelven a ver los resultados. «Borrar todo» elimina las sesiones del navegador.

## Recomendaciones para la prueba

- Hacer entre 5 y 8 sesiones con el mismo navegador y la misma resolución, con la ventana maximizada.
- Buena luz de frente, sin contraluz; cara centrada a unos 50–70 cm; no mover la cabeza bruscamente.
- Pedir que piense en voz alta durante T1–T3 y anotar lo que dice: las métricas indican *dónde* miró, no *si entendió*.
- Revisar con el participante su recorrido al final (entrevista retrospectiva).
- WebGazer tiene un error típico de 100–200 px: comparar áreas grandes, no casillas sueltas del tablero.

## Verificación

Se probaron dos sesiones completas en modo ratón con Chrome a 1536×782 (13-dic-2026): partida de ejemplo forzada, reinicio entre tareas y participantes, métricas, mapas individuales y de grupo, descargas y borrado, sin errores de JavaScript. El modo cámara se abrió con la cámara simulada de Chrome (carga, calibración y comprobación sin errores). **Ningún modo de cámara se probó con una cámara real.**

WebGazer.js tiene licencia GPLv3 (LGPLv3 para organizaciones pequeñas); se carga desde el CDN y no se incluye en el repositorio.
