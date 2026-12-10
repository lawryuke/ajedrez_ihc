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
3. **Tareas del análisis de tareas:** «Encuentra por qué 15. Db3 fue un error», «Compara con otra jugada». Medir el tiempo hasta la primera fijación en la explicación y en la flecha de amenaza, y si la mirada va del texto al tablero (señal de que el texto y la flecha se apoyan entre sí).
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

| URL | Modo |
|---|---|
| `http://localhost:8000/IAjedrez_motor.html?rastreo` | Cámara web con [WebGazer.js](https://webgazer.cs.brown.edu/) 3.4.0 (se descarga del CDN al empezar). |
| `http://localhost:8000/IAjedrez_motor.html?rastreo=raton` | Simulación: el ratón hace de mirada. Sirve para ensayar el procedimiento sin cámara. |
| `http://localhost:8000/IAjedrez_motor.html?rastreo=prueba` | **Prueba de cámara** (no graba): video, si se detecta la cara, avisos de distancia y centrado, punto de mirada en vivo con su área y frecuencia; permite calibrar y medir la precisión. Úsala antes de cada sesión real. |

## Procedimiento de una sesión

1. **Consentimiento:** código anónimo del participante (P01, P02…) y casilla de aceptación. El video se procesa en el navegador y no se guarda ni se envía; solo se guardan coordenadas.
2. **Calibración (modo cámara):** 9 puntos; el participante mira cada uno y hace 5 clics.
3. **Validación:** mira el centro 5 s; se calcula el error medio en píxeles. Si es mayor de 220 px se recomienda recalibrar.
4. **Tareas.** Una barra arriba muestra la consigna, el tiempo y el botón «Terminé»:
   - **T0 · Prueba de 5 segundos:** la pantalla se ve 5 s y luego se pregunta para qué sirve la herramienta, dónde buscaría los errores y qué recuerda del tablero.
   - **T1 · Revisar un error:** por qué 15. Db3 fue un error y qué hizo el rival.
   - **T2 · Comparar jugadas:** comparar 15. Db3 con otra jugada.
   - **T3 · Probar una idea:** probar una idea propia en el tablero.
5. **Después de cada tarea:** pregunta de facilidad SEQ (1 muy difícil – 7 muy fácil) y un comentario opcional.
6. **Resultados:** se muestran al terminar y quedan guardados en el navegador.

## Qué se calcula

- **Muestreo** a 30 Hz. En modo cámara, si no se detecta la cara durante más de 0,5 s, no se registran muestras.
- **Fijaciones** con el algoritmo **I-DT** (dispersión + duración mínima): 120 px y 150 ms con cámara, 50 px y 120 ms con ratón. Cada fijación se asigna al área donde cae la mayoría de sus muestras.
- **Por cada área de interés:** tiempo hasta la primera fijación, número de fijaciones antes de llegar a ella, número de fijaciones, permanencia total y visitas. Las áreas que la tarea necesita se marcan con ★ y aparecen aunque no se hayan mirado («no la miró»).
- **Recorrido:** la secuencia de áreas visitadas (las primeras 15).
- **Clics** durante la tarea, con su área.
- **Resumen de grupo** cuando hay varias sesiones: cuántos participantes miraron cada área necesaria, tiempo medio hasta la primera fijación y facilidad media.

## Áreas de interés

Se obtienen de la página en vivo, así que siguen a la interfaz aunque cambie de tamaño. Valen para la versión actual y para el rediseño v4, porque cada área acepta los selectores de las dos:

Pestañas o pasos · Explicación · Lista de errores · Leyenda de flechas · Navegación · Consulta o chat · Probar una idea · Tablero · Lista de jugadas · Gráfico de la partida · Resto del panel · Estado del motor.

Si una mirada cae en dos áreas, cuenta para la más específica (por ejemplo, Explicación antes que Resto del panel).

## Visualizaciones y exportación

- **Mapa de calor** y **recorrido numerado** (el círculo verde es la primera fijación y el tamaño indica la duración), dibujados sobre la pantalla con el contorno de las áreas como estaban al terminar la tarea.
- **Exportar JSON:** todas las sesiones con muestras, fijaciones, clics y respuestas.
- **Exportar CSV:** una fila por participante, tarea y área, lista para una hoja de cálculo.
- Desde la barra «Rastreo ocular · Abrir» se vuelven a ver los resultados. «Borrar todo» elimina las sesiones del navegador.

## Recomendaciones para la prueba

- Hacer entre 5 y 8 sesiones con el mismo navegador y la misma resolución, con la ventana maximizada.
- Buena luz de frente, sin contraluz; cara centrada a unos 50–70 cm; no mover la cabeza bruscamente.
- Pedir que piense en voz alta durante T1–T3 y anotar lo que dice: las métricas indican *dónde* miró, no *si entendió*.
- Revisar con el participante su recorrido al final (entrevista retrospectiva).
- WebGazer tiene un error típico de 100–200 px: comparar áreas grandes, no casillas sueltas del tablero.

## Verificación

Se probó la sesión completa en modo ratón con Chromium a 1440×900: las cuatro tareas, las preguntas, la escala SEQ, las métricas por área, el mapa de calor, el recorrido y la exportación CSV, sin errores de JavaScript. El modo prueba se ejecutó con la cámara simulada de Chromium (video, calibración, medición y apagado sin errores). **Ningún modo de cámara se probó con una cámara real**; sí se comprobó que WebGazer 3.4.0 y sus modelos de cara se descargan correctamente.

WebGazer.js tiene licencia GPLv3 (LGPLv3 para organizaciones pequeñas); se carga desde el CDN y no se incluye en el repositorio.
