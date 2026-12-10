'use strict';
// Rastreo ocular para pruebas de usabilidad de IAjedrez (ver docs/RASTREO_OCULAR.md).
// Solo se activa con la URL:
//   ?rastreo          cámara web con WebGazer.js (se descarga al empezar; el video no sale del navegador)
//   ?rastreo=raton    simulación: la posición del ratón hace de mirada (para probar sin cámara)
//   ?rastreo=prueba   prueba de cámara: video, detección de la cara, distancia y punto de mirada en vivo (no graba)
// Registra la mirada durante cada tarea, detecta fijaciones (algoritmo I-DT), calcula métricas por área de
// interés (AOI) y muestra mapa de calor y recorrido. Los datos quedan en este navegador y se exportan a JSON/CSV.
(function(){
const param = new URLSearchParams(location.search).get('rastreo');
if(param === null) return;
const MODO = param === 'raton' ? 'raton' : 'camara';
const PRUEBA = param === 'prueba';
const WEBGAZER = 'https://cdn.jsdelivr.net/npm/webgazer@3.4.0/dist/webgazer.js';
const CLAVE = 'iaj-rastreo-sesiones';
const HZ = 30;                                     // muestras por segundo
const IDT = MODO === 'raton' ? {disp: 50, min: 120} : {disp: 120, min: 150};   // dispersión (px) y duración mínima (ms)

// Áreas de interés. Se aceptan selectores de las dos versiones de la interfaz (v3 y v4); las que no existan se omiten.
// El orden importa: una mirada se asigna a la primera AOI (la más específica) que la contiene.
const AOIS = [
  {id: 'pasos',       nombre: 'Pestañas / pasos',     sel: ['#view-tabs', '.pasos']},
  {id: 'explicacion', nombre: 'Explicación',          sel: ['.rev', '#revision .paso', '#revision .bienv']},
  {id: 'errores',     nombre: 'Lista de errores',     sel: ['.results-table', '.err-progress', '#errores']},
  {id: 'leyenda',     nombre: 'Leyenda de flechas',   sel: ['#arrow-legend', '#leyenda']},
  {id: 'navegacion',  nombre: 'Navegación ‹ ›',       sel: ['.board-controls', '#nav', '#modo']},
  {id: 'consulta',    nombre: 'Consulta / chat',      sel: ['#ask-form', '#chat']},
  {id: 'probar',      nombre: 'Probar una idea',      sel: ['.exp-card']},
  {id: 'tablero',     nombre: 'Tablero',              sel: ['#board', '#tablero']},
  {id: 'jugadas',     nombre: 'Lista de jugadas',     sel: ['#tree', '#lista']},
  {id: 'grafica',     nombre: 'Gráfico de la partida', sel: ['#graf-wrap']},
  {id: 'respuestas',  nombre: 'Resto del panel',      sel: ['#results', '#revision']},
  {id: 'motor',       nombre: 'Estado del motor',     sel: ['#estado-motor']}
];
const NOMBRE_AOI = Object.fromEntries(AOIS.map(a => [a.id, a.nombre]));

// Tareas: prueba de 5 segundos + las tres tareas del análisis jerárquico (docs/FEEDBACK_USABILIDAD.md).
const TAREAS = [
  {id: 't0', titulo: 'Prueba de 5 segundos', texto: 'Mira la pantalla con atención. Se ocultará a los 5 segundos.', segundos: 5,
    preguntas: ['¿Para qué sirve esta herramienta?', '¿Dónde buscarías los errores de tu partida?', '¿Qué recuerdas haber visto en el tablero?'],
    objetivos: ['errores', 'tablero']},
  {id: 't1', titulo: 'Tarea 1 · Revisar un error', texto: 'Averigua por qué tu jugada 15. Db3 fue un error y qué hizo el rival después.', objetivos: ['errores', 'explicacion', 'tablero']},
  {id: 't2', titulo: 'Tarea 2 · Comparar jugadas', texto: 'Compara 15. Db3 con otra jugada posible y decide cuál era mejor.', objetivos: ['explicacion', 'tablero']},
  {id: 't3', titulo: 'Tarea 3 · Probar una idea', texto: 'Prueba en el tablero una idea tuya y comprueba qué pasa después.', objetivos: ['tablero', 'navegacion']}
];

// ---------- Estado ----------
const R = {fase: 'inicio', participante: '', sesion: null, tarea: -1, grabando: false, inicio: 0, ultima: null, raton: null, timer: null, reloj: null, precision: null, rects: null, rectsT: 0};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sesiones = () => { try{ return JSON.parse(localStorage.getItem(CLAVE) || '[]'); }catch(e){ return []; } };
function guardarSesion(s){
  const l = sesiones().filter(x => x.id !== s.id);
  l.push(s);
  try{ localStorage.setItem(CLAVE, JSON.stringify(l)); }
  catch(e){ aviso('No hay espacio en el navegador: exporta los datos y borra sesiones antiguas.'); }
}

// ---------- AOI ----------
function rectsAOI(){
  const ahora = performance.now();
  if(R.rects && ahora - R.rectsT < 250) return R.rects;
  R.rects = AOIS.map(a => {
    const els = a.sel.flatMap(s => [...document.querySelectorAll(s)]).filter(el => !el.closest('#rastreo-ui'));
    const rs = els.map(el => el.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
    return {id: a.id, rs};
  });
  R.rectsT = ahora;
  return R.rects;
}
function aoiEn(x, y){
  for(const a of rectsAOI()) if(a.rs.some(r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) return a.id;
  return x < 0 || y < 0 || x > innerWidth || y > innerHeight ? 'fuera' : 'otro';
}
// Foto de las AOI al terminar una tarea: sirve para dibujar el mapa sobre la distribución que tenía la pantalla.
const fotoAOI = () => rectsAOI().flatMap(a => a.rs.map(r => ({id: a.id, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height)})));

// ---------- Captura de la mirada ----------
function alMirar(x, y){
  if(x == null || y == null) return;
  R.ultima = {x, y, t: performance.now()};
  if(R.pruebaN) R.pruebaN();
  const p = $('rastreo-punto');
  if(p && (R.fase === 'validacion' || R.fase === 'prueba')){ p.style.transform = `translate(${x}px,${y}px)`; }
  if(R.validando) R.validando.push([x, y]);
}
function muestrear(){
  if(!R.grabando || !R.ultima) return;
  if(MODO === 'camara' && performance.now() - R.ultima.t > 500) return;   // sin cara detectada: no se inventan datos
  const tarea = R.sesion.tareas[R.tarea];
  const x = Math.round(R.ultima.x), y = Math.round(R.ultima.y);
  tarea.muestras.push([Math.round(performance.now() - R.inicio), x, y, aoiEn(x, y)]);
}
function cargarScript(src){
  return new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No se pudo descargar WebGazer.js. Revisa tu conexión.')); document.head.appendChild(s); });
}
async function iniciarCaptura(){
  if(MODO === 'raton'){
    document.addEventListener('mousemove', e => alMirar(e.clientX, e.clientY), {passive: true});
    return;
  }
  if(!window.webgazer) await cargarScript(WEBGAZER);
  await webgazer.setRegression('ridge').setGazeListener(d => { if(d) alMirar(d.x, d.y); }).saveDataAcrossSessions(false).begin();
  webgazer.showVideoPreview(true).showPredictionPoints(false).applyKalmanFilter(true);
}
const verVideo = v => { if(MODO === 'camara' && window.webgazer){ webgazer.showVideoPreview(v); webgazer.showFaceOverlay(v); webgazer.showFaceFeedbackBox(v); } };

// ---------- Fijaciones (I-DT: dispersión + duración mínima) ----------
function fijaciones(muestras){
  const out = [], pts = muestras.filter(m => m[3] !== 'fuera');
  let i = 0;
  const disp = (a, b) => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for(let k = a; k <= b; k++){ const [, x, y] = pts[k]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return (x1 - x0) + (y1 - y0); };
  while(i < pts.length){
    let j = i;
    while(j + 1 < pts.length && pts[j + 1][0] - pts[i][0] < IDT.min) j++;
    if(j + 1 >= pts.length && pts[j][0] - pts[i][0] < IDT.min) break;
    if(disp(i, j) <= IDT.disp){
      while(j + 1 < pts.length && disp(i, j + 1) <= IDT.disp) j++;
      const grupo = pts.slice(i, j + 1);
      const cuenta = {};
      grupo.forEach(m => cuenta[m[3]] = (cuenta[m[3]] || 0) + 1);
      out.push({t: grupo[0][0], d: grupo[grupo.length - 1][0] - grupo[0][0] + Math.round(1000 / HZ),
        x: Math.round(grupo.reduce((s, m) => s + m[1], 0) / grupo.length), y: Math.round(grupo.reduce((s, m) => s + m[2], 0) / grupo.length),
        aoi: Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a])[0]});
      i = j + 1;
    } else i++;
  }
  return out;
}

// ---------- Métricas ----------
function metricas(t){
  const fx = t.fijaciones = fijaciones(t.muestras);
  const porAOI = {};
  let anterior = null;
  fx.forEach((f, k) => {
    const m = porAOI[f.aoi] = porAOI[f.aoi] || {ttff: f.t, antes: k, n: 0, permanencia: 0, visitas: 0};
    m.n++; m.permanencia += f.d;
    if(f.aoi !== anterior) m.visitas++;
    anterior = f.aoi;
  });
  const recorrido = [];
  fx.forEach(f => { if(recorrido[recorrido.length - 1] !== f.aoi && f.aoi !== 'otro') recorrido.push(f.aoi); });
  t.metricas = {
    duracion: t.fin - t.inicioRel, muestras: t.muestras.length, clics: t.clics.length,
    fijaciones: fx.length, fijMedia: fx.length ? Math.round(fx.reduce((s, f) => s + f.d, 0) / fx.length) : 0,
    porAOI, recorrido: recorrido.slice(0, 15)
  };
}

// ---------- Interfaz del rastreo ----------
const $ = id => document.getElementById(id);
function aviso(t){ const a = $('rastreo-aviso'); if(a){ a.textContent = t; a.hidden = !t; } }
document.head.insertAdjacentHTML('beforeend', `<style>
#rastreo-ui{position:fixed;inset:0;pointer-events:none;z-index:2147483000;font:14px/1.45 Inter,system-ui,sans-serif;color:#15233a}
#rastreo-ui *{box-sizing:border-box}
#rastreo-ui button{font:inherit;cursor:pointer}
.rz-capa{position:fixed;inset:0;background:#f5f7fb;pointer-events:auto;display:flex;align-items:center;justify-content:center;padding:20px;overflow:auto}
.rz-tarjeta{background:#fff;border:1px solid #dfe5ed;border-radius:16px;box-shadow:0 20px 60px #0b1c3526;padding:24px;max-width:620px;width:100%;display:flex;flex-direction:column;gap:12px}
.rz-tarjeta h2{margin:0;font-size:20px}.rz-tarjeta p{margin:0}
.rz-sub{color:#5d6d83;font-size:13px}
.rz-prim{border:0;background:#1d5fd6;color:#fff;border-radius:10px;padding:10px 16px;font-weight:700}
.rz-prim:disabled{opacity:.45;cursor:not-allowed}
.rz-sec{border:1px solid #d3dbe6;background:#fff;border-radius:10px;padding:9px 14px;font-weight:600}
.rz-fila{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.rz-campo{border:1px solid #d3dbe6;border-radius:9px;padding:9px 11px;font:inherit;width:100%}
.rz-check{display:flex;gap:8px;align-items:flex-start;font-size:13px}
.rz-barra{position:fixed;top:8px;left:50%;transform:translateX(-50%);pointer-events:auto;background:#162c4e;color:#fff;border-radius:14px;padding:9px 12px 9px 16px;display:flex;align-items:center;gap:12px;box-shadow:0 10px 30px #0b1c3540;max-width:min(760px,96vw)}
.rz-barra b{font-size:12px;color:#b9c9e2;text-transform:uppercase;letter-spacing:.04em;display:block}
.rz-barra .rz-prim{background:#fff;color:#162c4e;padding:7px 12px;white-space:nowrap}
.rz-rec{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#fecaca;white-space:nowrap}
.rz-rec i{width:9px;height:9px;border-radius:50%;background:#ef4444;animation:rzp 1s infinite}
@keyframes rzp{50%{opacity:.3}}
.rz-punto{position:fixed;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;background:#ef4444;border:3px solid #fff;box-shadow:0 0 0 2px #ef4444;pointer-events:auto;cursor:pointer;display:grid;place-items:center;color:#fff;font:700 11px sans-serif}
.rz-punto.ok{background:#22c55e;box-shadow:0 0 0 2px #22c55e;pointer-events:none}
.rz-guia{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);text-align:center;max-width:420px;color:#33445c;pointer-events:none}
#rastreo-punto{position:fixed;left:-8px;top:-8px;width:16px;height:16px;border-radius:50%;background:#1d5fd6aa;pointer-events:none}
.rz-seq{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}
.rz-seq button{border:1px solid #d3dbe6;background:#fff;border-radius:9px;padding:8px 0;font-weight:700}
.rz-seq button[aria-pressed="true"]{background:#1d5fd6;color:#fff;border-color:#1d5fd6}
.rz-tabla{border-collapse:collapse;width:100%;font-size:12.5px}
.rz-tabla th,.rz-tabla td{border-bottom:1px solid #e8edf3;padding:5px 6px;text-align:left}
.rz-tabla th{color:#5d6d83;font-weight:600}
.rz-tabla tr.obj td:first-child{font-weight:700}
.rz-tabla td.num{text-align:right;font-variant-numeric:tabular-nums}
.rz-res{max-width:980px}
.rz-tarea{border:1px solid #e2e7ef;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:8px}
.rz-chip{display:inline-block;background:#eaf1fe;color:#1446a8;border-radius:7px;padding:1px 7px;font-size:12px;margin:1px}
.rz-lienzo{position:fixed;inset:0;pointer-events:auto}
.rz-lienzo-barra{position:fixed;top:8px;right:8px;display:flex;gap:6px;pointer-events:auto}
#rastreo-aviso{color:#c0362c;font-size:13px}
#webgazerVideoContainer{z-index:2147483600 !important;top:auto !important;bottom:16px !important;left:calc(30% - 160px) !important;border-radius:10px;overflow:hidden;box-shadow:0 6px 20px #0004;pointer-events:none}
</style>`);
document.body.insertAdjacentHTML('beforeend', '<div id="rastreo-ui" aria-live="polite"></div>');
const UI = $('rastreo-ui');

function pintar(html){ UI.innerHTML = html; }

function pantallaInicio(){
  R.fase = 'inicio';
  const n = sesiones().length;
  pintar(`<div class="rz-capa"><div class="rz-tarjeta">
    <h2>Prueba de rastreo ocular</h2>
    <p>Vamos a registrar <b>dónde miras</b> mientras haces ${TAREAS.length} tareas cortas en IAjedrez. No hay respuestas correctas: evaluamos la interfaz, no a ti.</p>
    <p class="rz-sub">${MODO === 'camara'
      ? 'Se usa tu cámara web con WebGazer.js. <b>El video se procesa en este navegador y no se guarda ni se envía</b>: solo se guardan coordenadas de la mirada. Siéntate a la distancia habitual, con buena luz de frente y sin moverte mucho.'
      : 'Modo simulación: la posición del ratón hace de mirada. Sirve para probar el procedimiento sin cámara.'}</p>
    <label class="rz-sub" for="rz-part">Código del participante (sin nombre real)</label>
    <input id="rz-part" class="rz-campo" placeholder="Ej.: P01" maxlength="20" value="${esc(R.participante || 'P' + String(n + 1).padStart(2, '0'))}">
    <label class="rz-check"><input type="checkbox" id="rz-ok"> Acepto participar. Puedo detener la prueba cuando quiera y mis datos son anónimos.</label>
    <p id="rastreo-aviso" hidden></p>
    <div class="rz-fila"><button class="rz-prim" data-rz="empezar" disabled>${MODO === 'camara' ? 'Encender cámara y calibrar' : 'Empezar'}</button>
      ${n ? `<button class="rz-sec" data-rz="resultados">Ver resultados guardados (${n})</button>` : ''}
      <button class="rz-sec" data-rz="salir">Salir sin grabar</button></div>
  </div></div>`);
  $('rz-ok').addEventListener('change', e => { UI.querySelector('[data-rz="empezar"]').disabled = !e.target.checked; });
}

// Calibración: 9 puntos, 5 clics en cada uno mirándolo. Cada clic entrena a WebGazer.
const PUNTOS = [[10,10],[50,10],[90,10],[10,50],[50,50],[90,50],[10,90],[50,90],[90,90]];
function pantallaCalibracion(){
  R.fase = 'calibracion';
  R.clicsCal = PUNTOS.map(() => 0);
  pintar(`<div class="rz-capa" style="background:#fff"></div>
    <div class="rz-guia" style="top:30%"><h2 style="margin:0 0 6px">Calibración</h2><p>Mira cada punto rojo y haz <b>5 clics</b> sobre él sin dejar de mirarlo. Se pondrá verde.</p><p class="rz-sub">Comprueba en el video de abajo que tu cara se ve dentro del recuadro.</p></div>
    ${PUNTOS.map(([x, y], k) => `<button class="rz-punto" data-cal="${k}" style="left:${x}%;top:${y}%" aria-label="Punto ${k + 1}">5</button>`).join('')}`);
}
function pantallaValidacion(){
  R.fase = 'validacion';
  pintar(`<div class="rz-capa" style="background:#fff"></div>
    <div class="rz-guia" style="top:30%"><h2 style="margin:0 0 6px">Comprobación</h2><p>Mira fijamente el punto del centro durante 5 segundos <b>sin mover el ratón</b>.</p></div>
    <span class="rz-punto ok" style="left:50%;top:50%;background:#1d5fd6;box-shadow:0 0 0 2px #1d5fd6"></span><span id="rastreo-punto"></span>`);
  verVideo(false);
  setTimeout(() => { R.validando = []; }, 1500);
  setTimeout(() => {
    const v = R.validando || []; R.validando = null;
    const cx = innerWidth / 2, cy = innerHeight / 2;
    R.precision = v.length ? Math.round(v.reduce((s, [x, y]) => s + Math.hypot(x - cx, y - cy), 0) / v.length) : null;
    pantallaPrecision();
  }, 5000);
}
function pantallaPrecision(){
  const p = R.precision;
  const nivel = p === null ? 'sin datos (no se detectó tu cara)' : p < 120 ? 'buena' : p < 220 ? 'regular' : 'baja';
  pintar(`<div class="rz-capa"><div class="rz-tarjeta">
    <h2>Precisión ${esc(nivel)}</h2>
    <p>${p === null ? 'No llegaron datos de la mirada. Revisa la luz y que tu cara se vea en el video.' : `El error medio fue de <b>${p} px</b> en una pantalla de ${innerWidth}×${innerHeight}. ${p < 220 ? 'Alcanza para las áreas grandes de IAjedrez (tablero, panel, lista).' : 'Conviene recalibrar antes de seguir.'}`}</p>
    <div class="rz-fila">${PRUEBA ? '<button class="rz-prim" data-rz="prueba">Volver a la prueba de cámara</button>' : `<button class="rz-prim" data-rz="tareas" ${p === null ? 'disabled' : ''}>Empezar las tareas</button>`}<button class="rz-sec" data-rz="recalibrar">Recalibrar</button></div>
  </div></div>`);
}

// ---------- Prueba de cámara (?rastreo=prueba) ----------
function pantallaPruebaInicio(){
  R.fase = 'prueba-inicio';
  pintar(`<div class="rz-capa"><div class="rz-tarjeta">
    <h2>Prueba de cámara</h2>
    <p>Comprueba que la cámara te ve bien antes de una sesión real. <b>No se graba nada.</b></p>
    <p class="rz-sub">Verás tu video abajo a la izquierda, si se detecta tu cara, a qué distancia estás y un punto que sigue tu mirada. El punto será impreciso hasta que calibres.</p>
    <p id="rastreo-aviso" hidden></p>
    <div class="rz-fila"><button class="rz-prim" data-rz="prueba-on">Encender cámara</button><button class="rz-sec" data-rz="salir">Salir</button></div>
  </div></div>`);
}
function estadoCara(){
  const v = document.getElementById('webgazerVideoFeed');
  let pos = null;
  try{ pos = webgazer.getTracker().getPositions(); }catch(e){}
  if(!v || !v.videoWidth) return {txt: 'Esperando el video…', nivel: 'mal'};
  // WebGazer no borra la última cara al perderla: si la malla no cambia en 1 s, se da por perdida.
  const ahora = performance.now();
  if(pos !== R.caraRef){ R.caraRef = pos; R.caraT = ahora; }
  if(!pos || !pos.length || ahora - R.caraT > 1000) return {txt: 'No se detecta tu cara', nivel: 'mal'};
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  pos.forEach(q => { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
  const ancho = (x1 - x0) / v.videoWidth, cx = (x0 + x1) / 2 / v.videoWidth, cy = (y0 + y1) / 2 / v.videoHeight;
  const avisos = [];
  if(ancho < .22) avisos.push('acércate un poco');
  if(ancho > .55) avisos.push('aléjate un poco');
  if(cx < .35 || cx > .65) avisos.push('céntrate horizontalmente');
  if(cy < .3 || cy > .7) avisos.push(cy < .3 ? 'baja un poco la cámara o súbete' : 'sube la cámara o bájate');
  return {txt: avisos.length ? 'Cara detectada: ' + avisos.join(', ') : 'Cara detectada, bien ubicada', nivel: avisos.length ? 'regular' : 'bien', ancho: Math.round(ancho * 100)};
}
function pantallaPrueba(){
  R.fase = 'prueba';
  verVideo(true);
  if(window.webgazer) webgazer.showPredictionPoints(false);
  pintar(`<span id="rastreo-punto" style="width:22px;height:22px;left:-11px;top:-11px;background:#ef4444cc;border:2px solid #fff;box-shadow:0 0 0 1px #ef4444"></span>
    <div class="rz-barra" style="flex-wrap:wrap;max-width:min(900px,96vw)">
      <div style="min-width:260px"><b>Prueba de cámara · no se graba</b><span id="rz-cara">…</span></div>
      <div style="font-size:12px;color:#cbd8ec;min-width:170px">Mirada: <span id="rz-xy">—</span><br>Área: <span id="rz-area">—</span> · <span id="rz-hz">0</span> Hz</div>
      <button class="rz-prim" data-rz="prueba-cal">Calibrar</button>
      <button class="rz-prim" data-rz="prueba-val" ${R.calibrado ? '' : 'disabled title="Calibra primero"'}>Medir precisión</button>
      <button class="rz-prim" data-rz="prueba-off">Apagar cámara</button>
    </div>`);
  clearInterval(R.pruebaT);
  let n = 0, cuenta = 0;
  R.pruebaN = () => cuenta++;
  R.pruebaT = setInterval(() => {
    if(R.fase !== 'prueba'){ clearInterval(R.pruebaT); return; }
    const c = estadoCara(), el = $('rz-cara');
    if(el){ el.textContent = c.txt; el.style.color = {bien: '#86efac', regular: '#fde68a', mal: '#fca5a5'}[c.nivel]; }
    const u = R.ultima, fresca = u && performance.now() - u.t < 500;
    $('rz-xy').textContent = fresca ? `${Math.round(u.x)}, ${Math.round(u.y)}` : R.calibrado ? 'sin datos' : 'calibra para verla';
    $('rz-area').textContent = fresca ? (NOMBRE_AOI[aoiEn(u.x, u.y)] || aoiEn(u.x, u.y)) : '—';
    const p = $('rastreo-punto'); if(p) p.style.opacity = fresca ? 1 : .25;
    if(++n % 2 === 0){ $('rz-hz').textContent = cuenta; cuenta = 0; }
  }, 500);
}

function crearSesion(){
  R.sesion = {id: Date.now().toString(36), participante: R.participante, modo: MODO, fecha: new Date().toISOString(),
    pantalla: {w: innerWidth, h: innerHeight}, precision: R.precision, pagina: location.pathname, tareas: []};
}
function siguienteTarea(){
  R.tarea++;
  if(R.tarea >= TAREAS.length){ terminar(); return; }
  const T = TAREAS[R.tarea];
  R.fase = 'tarea-lista';
  pintar(`<div class="rz-barra"><div><b>${esc(T.titulo)} · ${R.tarea + 1} de ${TAREAS.length}</b>${esc(T.texto)}</div><button class="rz-prim" data-rz="iniciar">Empezar</button></div>`);
}
function iniciarTarea(){
  const T = TAREAS[R.tarea];
  const t = {id: T.id, titulo: T.titulo, texto: T.texto, objetivos: T.objetivos, muestras: [], clics: [], respuestas: [], seq: null, comentario: ''};
  R.sesion.tareas[R.tarea] = t;
  R.inicio = performance.now(); t.inicioRel = 0; R.grabando = true;
  R.timer = setInterval(muestrear, 1000 / HZ);
  if(T.segundos){
    pintar('');
    setTimeout(() => detenerTarea(), T.segundos * 1000);
    return;
  }
  R.fase = 'tarea';
  pintar(`<div class="rz-barra"><div><b>${esc(T.titulo)} · ${R.tarea + 1} de ${TAREAS.length}</b>${esc(T.texto)}</div><span class="rz-rec"><i></i><span id="rz-reloj">0:00</span></span><button class="rz-prim" data-rz="termine">Terminé</button></div>`);
  R.reloj = setInterval(() => { const s = Math.floor((performance.now() - R.inicio) / 1000); const r = $('rz-reloj'); if(r) r.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 500);
}
function detenerTarea(){
  R.grabando = false; clearInterval(R.timer); clearInterval(R.reloj);
  const t = R.sesion.tareas[R.tarea];
  t.fin = Math.round(performance.now() - R.inicio);
  t.aois = fotoAOI();
  metricas(t);
  guardarSesion(R.sesion);
  const T = TAREAS[R.tarea];
  if(T.preguntas) pantallaPreguntas(T); else pantallaSEQ();
}
function pantallaPreguntas(T){
  R.fase = 'preguntas';
  pintar(`<div class="rz-capa"><div class="rz-tarjeta">
    <h2>¿Qué viste?</h2><p class="rz-sub">Responde con tus palabras, sin volver a mirar la pantalla.</p>
    ${T.preguntas.map((q, k) => `<label class="rz-sub" for="rz-q${k}">${esc(q)}</label><textarea id="rz-q${k}" class="rz-campo" rows="2"></textarea>`).join('')}
    <div class="rz-fila"><button class="rz-prim" data-rz="respuestas">Siguiente</button></div>
  </div></div>`);
}
// Single Ease Question (1–7): una pregunta estándar de facilidad tras cada tarea.
function pantallaSEQ(){
  R.fase = 'seq';
  pintar(`<div class="rz-capa"><div class="rz-tarjeta">
    <h2>¿Qué tan fácil o difícil fue esta tarea?</h2>
    <div class="rz-seq" role="radiogroup" aria-label="1 muy difícil, 7 muy fácil">${[1,2,3,4,5,6,7].map(n => `<button data-seq="${n}" role="radio" aria-pressed="false">${n}</button>`).join('')}</div>
    <div class="rz-fila rz-sub" style="justify-content:space-between"><span>1 · Muy difícil</span><span>7 · Muy fácil</span></div>
    <label class="rz-sub" for="rz-com">¿Algo te confundió? (opcional)</label><textarea id="rz-com" class="rz-campo" rows="2"></textarea>
    <div class="rz-fila"><button class="rz-prim" data-rz="seq" disabled>Siguiente</button></div>
  </div></div>`);
}
function terminar(){
  R.fase = 'fin';
  R.sesion.terminada = true;
  guardarSesion(R.sesion);
  if(MODO === 'camara' && window.webgazer){ try{ webgazer.end(); }catch(e){} }
  pantallaResultados(R.sesion.id);
}

// ---------- Resultados ----------
const ms = v => v === undefined || v === null ? '—' : v >= 1000 ? (v / 1000).toFixed(1) + ' s' : v + ' ms';
function tablaTarea(t){
  const m = t.metricas || {porAOI: {}};
  const filas = AOIS.filter(a => m.porAOI[a.id] || t.objetivos.includes(a.id)).map(a => {
    const x = m.porAOI[a.id];
    return `<tr class="${t.objetivos.includes(a.id) ? 'obj' : ''}"><td>${esc(a.nombre)}${t.objetivos.includes(a.id) ? ' ★' : ''}</td><td class="num">${x ? ms(x.ttff) : 'no la miró'}</td><td class="num">${x ? x.antes : '—'}</td><td class="num">${x ? x.n : 0}</td><td class="num">${x ? ms(x.permanencia) : '—'}</td><td class="num">${x ? x.visitas : 0}</td></tr>`;
  }).join('');
  return `<table class="rz-tabla"><thead><tr><th>Área (★ = la que la tarea necesita)</th><th>1.ª fijación</th><th>Fijaciones antes</th><th>Fijaciones</th><th>Permanencia</th><th>Visitas</th></tr></thead><tbody>${filas}</tbody></table>`;
}
function pantallaResultados(idSesion){
  R.fase = 'resultados';
  const l = sesiones();
  const s = l.find(x => x.id === idSesion) || l[l.length - 1];
  const otras = l.filter(x => x !== s);
  pintar(`<div class="rz-capa"><div class="rz-tarjeta rz-res">
    <div class="rz-fila" style="justify-content:space-between"><h2>Resultados · ${esc(s ? s.participante : '')}</h2><button class="rz-sec" data-rz="cerrar">Volver a IAjedrez</button></div>
    ${s ? `<p class="rz-sub">${esc(new Date(s.fecha).toLocaleString('es'))} · ${s.modo === 'camara' ? 'cámara web' : 'simulación con ratón'} · pantalla ${s.pantalla.w}×${s.pantalla.h}${s.precision !== null && s.precision !== undefined ? ` · precisión ≈ ${s.precision} px` : ''}</p>
    ${s.tareas.filter(Boolean).map((t, k) => `<section class="rz-tarea">
      <div class="rz-fila" style="justify-content:space-between"><b>${esc(t.titulo)}</b><span class="rz-sub">${t.metricas ? `${ms(t.metricas.duracion)} · ${t.metricas.fijaciones} fijaciones (media ${ms(t.metricas.fijMedia)}) · ${t.metricas.clics} clics` : ''}${t.seq ? ` · facilidad ${t.seq}/7` : ''}</span></div>
      ${t.metricas && t.metricas.recorrido.length ? `<div class="rz-sub">Recorrido: ${t.metricas.recorrido.map(a => `<span class="rz-chip">${esc(NOMBRE_AOI[a] || a)}</span>`).join(' → ')}</div>` : ''}
      ${tablaTarea(t)}
      ${t.respuestas && t.respuestas.length ? `<div class="rz-sub">${t.respuestas.map(r => `<div><b>${esc(r.q)}</b> ${esc(r.a) || '—'}</div>`).join('')}</div>` : ''}
      ${t.comentario ? `<div class="rz-sub"><b>Comentario:</b> ${esc(t.comentario)}</div>` : ''}
      <div class="rz-fila"><button class="rz-sec" data-ver="calor" data-s="${s.id}" data-t="${k}">Ver mapa de calor</button><button class="rz-sec" data-ver="recorrido" data-s="${s.id}" data-t="${k}">Ver recorrido</button></div>
    </section>`).join('')}` : '<p>No hay sesiones guardadas.</p>'}
    ${l.length > 1 ? resumenGrupo(l) : ''}
    <div class="rz-fila">
      <button class="rz-prim" data-rz="json">Exportar todo (JSON)</button><button class="rz-sec" data-rz="csv">Exportar métricas (CSV)</button>
      ${otras.length ? `<select class="rz-campo" style="width:auto" id="rz-otra"><option value="">Ver otra sesión…</option>${otras.map(o => `<option value="${o.id}">${esc(o.participante)} · ${esc(new Date(o.fecha).toLocaleDateString('es'))}</option>`).join('')}</select>` : ''}
      <button class="rz-sec" data-rz="nueva">Nueva sesión</button><button class="rz-sec" data-rz="borrar">Borrar todo</button>
    </div>
    <p class="rz-sub">El mapa se dibuja sobre la pantalla actual con el contorno de las áreas como estaban al terminar la tarea. Mirar no es entender: compara con las respuestas y la facilidad declarada.</p>
  </div></div>`);
  const sel = $('rz-otra');
  if(sel) sel.addEventListener('change', e => { if(e.target.value) pantallaResultados(e.target.value); });
}
// Promedios entre participantes: tiempo hasta la primera fijación en las áreas que cada tarea necesita.
function resumenGrupo(l){
  const filas = TAREAS.map(T => {
    const ts = l.map(s => s.tareas.find(t => t && t.id === T.id)).filter(t => t && t.metricas);
    if(!ts.length) return '';
    return T.objetivos.map(a => {
      const v = ts.map(t => t.metricas.porAOI[a]).filter(Boolean);
      const media = v.length ? Math.round(v.reduce((s, x) => s + x.ttff, 0) / v.length) : null;
      const seq = ts.filter(t => t.seq).map(t => t.seq);
      return `<tr><td>${esc(T.titulo)}</td><td>${esc(NOMBRE_AOI[a])}</td><td class="num">${v.length} de ${ts.length}</td><td class="num">${ms(media)}</td><td class="num">${seq.length ? (seq.reduce((s, x) => s + x, 0) / seq.length).toFixed(1) : '—'}</td></tr>`;
    }).join('');
  }).join('');
  return `<section class="rz-tarea"><b>Resumen de ${l.length} participantes</b><table class="rz-tabla"><thead><tr><th>Tarea</th><th>Área necesaria</th><th>La miraron</th><th>1.ª fijación (media)</th><th>Facilidad media</th></tr></thead><tbody>${filas}</tbody></table></section>`;
}

// Mapa de calor (fijaciones ponderadas por duración) o recorrido numerado, sobre la pantalla.
function dibujar(tipo, idSesion, k){
  const s = sesiones().find(x => x.id === idSesion);
  const t = s && s.tareas[k];
  if(!t) return;
  const sx = innerWidth / s.pantalla.w, sy = innerHeight / s.pantalla.h;
  const fx = (t.fijaciones || []).map(f => ({...f, x: f.x * sx, y: f.y * sy}));
  pintar(`<canvas class="rz-lienzo" id="rz-lienzo"></canvas><div class="rz-lienzo-barra"><span class="rz-sec" style="cursor:default">${esc(t.titulo)} · ${tipo === 'calor' ? 'mapa de calor' : 'recorrido'} · ${fx.length} fijaciones</span><button class="rz-prim" data-rz="volver-res" data-s="${idSesion}">Cerrar</button></div>`);
  const cv = $('rz-lienzo'), dpr = devicePixelRatio || 1;
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  c.fillStyle = 'rgba(10,20,40,.35)'; c.fillRect(0, 0, innerWidth, innerHeight);
  (t.aois || []).forEach(a => {
    c.strokeStyle = 'rgba(255,255,255,.8)'; c.setLineDash([6, 4]); c.lineWidth = 1.5;
    c.strokeRect(a.x * sx, a.y * sy, a.w * sx, a.h * sy);
    c.setLineDash([]); c.fillStyle = '#fff'; c.font = '600 11px system-ui';
    c.fillText(NOMBRE_AOI[a.id] || a.id, a.x * sx + 5, a.y * sy + 14);
  });
  if(tipo === 'calor'){
    const w = innerWidth, h = innerHeight, cap = document.createElement('canvas');
    cap.width = w; cap.height = h;
    const g = cap.getContext('2d');
    const max = Math.max(1, ...fx.map(f => f.d));
    fx.forEach(f => {
      const r = 70, gr = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      gr.addColorStop(0, `rgba(0,0,0,${Math.min(1, .25 + f.d / max * .55)})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(f.x, f.y, r, 0, 7); g.fill();
    });
    const img = g.getImageData(0, 0, w, h), d = img.data;
    let tope = 1;
    for(let i = 3; i < d.length; i += 4) tope = Math.max(tope, d[i]);
    for(let i = 0; i < d.length; i += 4){
      const v = d[i + 3] / tope;
      if(!v){ continue; }
      // azul → verde → amarillo → rojo
      const col = v < .33 ? [30, 90 + v * 450, 255] : v < .66 ? [(v - .33) * 770, 240, 255 - (v - .33) * 770] : [255, 240 - (v - .66) * 700, 0];
      d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = Math.min(220, 60 + v * 200);
    }
    g.putImageData(img, 0, 0);
    c.drawImage(cap, 0, 0, w, h);
  } else {
    c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1.5;
    c.beginPath(); fx.forEach((f, i) => i ? c.lineTo(f.x, f.y) : c.moveTo(f.x, f.y)); c.stroke();
    fx.forEach((f, i) => {
      const r = Math.max(9, Math.min(34, Math.sqrt(f.d) * .9));
      c.fillStyle = i === 0 ? 'rgba(34,197,94,.85)' : 'rgba(29,95,214,.75)';
      c.beginPath(); c.arc(f.x, f.y, r, 0, 7); c.fill();
      c.strokeStyle = '#fff'; c.stroke();
      c.fillStyle = '#fff'; c.font = '700 11px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(i + 1), f.x, f.y);
    });
    c.textAlign = 'start'; c.textBaseline = 'alphabetic';
  }
}

function descargar(nombre, texto, tipo){
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], {type: tipo}));
  a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function csv(){
  const cab = ['participante','modo','fecha','precision_px','tarea','aoi','objetivo','ttff_ms','fijaciones_antes','fijaciones','permanencia_ms','visitas','duracion_tarea_ms','facilidad_seq'];
  const filas = [cab.join(',')];
  sesiones().forEach(s => s.tareas.filter(t => t && t.metricas).forEach(t => {
    const ids = new Set([...Object.keys(t.metricas.porAOI), ...t.objetivos]);
    ids.forEach(a => {
      const x = t.metricas.porAOI[a];
      filas.push([s.participante, s.modo, s.fecha, s.precision ?? '', t.id, a, t.objetivos.includes(a) ? 1 : 0, x ? x.ttff : '', x ? x.antes : '', x ? x.n : 0, x ? x.permanencia : 0, x ? x.visitas : 0, t.metricas.duracion, t.seq ?? '']
        .map(v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(','));
    });
  }));
  return filas.join('\n');
}

// ---------- Eventos ----------
document.addEventListener('click', e => {
  if(R.grabando && !e.target.closest('#rastreo-ui')){
    const t = R.sesion.tareas[R.tarea];
    t.clics.push([Math.round(performance.now() - R.inicio), e.clientX, e.clientY, aoiEn(e.clientX, e.clientY)]);
  }
}, true);
UI.addEventListener('click', async e => {
  const cal = e.target.closest('[data-cal]');
  if(cal){
    const k = +cal.dataset.cal;
    R.clicsCal[k]++;
    cal.textContent = Math.max(0, 5 - R.clicsCal[k]);
    if(R.clicsCal[k] >= 5){ cal.classList.add('ok'); cal.textContent = '✓'; }
    if(R.clicsCal.every(n => n >= 5)){ R.calibrado = true; setTimeout(PRUEBA ? pantallaPrueba : pantallaValidacion, 400); }
    return;
  }
  const seq = e.target.closest('[data-seq]');
  if(seq){
    UI.querySelectorAll('[data-seq]').forEach(b => b.setAttribute('aria-pressed', String(b === seq)));
    R.seqElegida = +seq.dataset.seq;
    UI.querySelector('[data-rz="seq"]').disabled = false;
    return;
  }
  const ver = e.target.closest('[data-ver]');
  if(ver){ dibujar(ver.dataset.ver, ver.dataset.s, +ver.dataset.t); return; }
  const b = e.target.closest('[data-rz]');
  if(!b || b.disabled) return;
  switch(b.dataset.rz){
    case 'empezar':
      R.participante = ($('rz-part').value || '').trim() || 'P';
      b.disabled = true; aviso(MODO === 'camara' ? 'Pidiendo permiso para la cámara…' : '');
      try{ await iniciarCaptura(); }
      catch(err){ aviso((err && err.message) || 'No se pudo usar la cámara.'); b.disabled = false; return; }
      if(MODO === 'camara') pantallaCalibracion(); else { R.precision = null; crearSesion(); R.tarea = -1; siguienteTarea(); }
      break;
    case 'prueba-on':
      b.disabled = true; aviso('Pidiendo permiso para la cámara…');
      try{ await iniciarCaptura(); }
      catch(err){ aviso((err && err.message) || 'No se pudo usar la cámara. Revisa el permiso del navegador.'); b.disabled = false; return; }
      pantallaPrueba(); break;
    case 'prueba': pantallaPrueba(); break;
    case 'prueba-cal': verVideo(true); pantallaCalibracion(); break;
    case 'prueba-val': pantallaValidacion(); break;
    case 'prueba-off': if(window.webgazer){ try{ webgazer.end(); }catch(e){} } R.fase = 'fin-prueba'; pintar(`<div class="rz-barra" style="padding:6px 8px 6px 14px"><span style="font-size:12px">Cámara apagada</span><button class="rz-prim" data-rz="nueva">Volver a probar</button></div>`); break;
    case 'recalibrar': verVideo(true); if(window.webgazer) webgazer.clearData(); pantallaCalibracion(); break;
    case 'tareas': crearSesion(); R.tarea = -1; siguienteTarea(); break;
    case 'iniciar': iniciarTarea(); break;
    case 'termine': detenerTarea(); break;
    case 'respuestas': {
      const T = TAREAS[R.tarea];
      R.sesion.tareas[R.tarea].respuestas = T.preguntas.map((q, k) => ({q, a: ($('rz-q' + k).value || '').trim()}));
      guardarSesion(R.sesion); pantallaSEQ(); break;
    }
    case 'seq': {
      const t = R.sesion.tareas[R.tarea];
      t.seq = R.seqElegida; t.comentario = ($('rz-com').value || '').trim(); R.seqElegida = null;
      guardarSesion(R.sesion); siguienteTarea(); break;
    }
    case 'resultados': pantallaResultados(); break;
    case 'volver-res': pantallaResultados(b.dataset.s); break;
    case 'cerrar': case 'salir': pintar(`<div class="rz-barra" style="padding:6px 8px 6px 14px"><span style="font-size:12px">Rastreo ocular</span><button class="rz-prim" data-rz="abrir">Abrir</button></div>`); break;
    case 'abrir': R.fase === 'fin' || sesiones().length ? pantallaResultados() : pantallaInicio(); break;
    case 'nueva': location.reload(); break;
    case 'json': descargar('iajedrez-rastreo.json', JSON.stringify(sesiones(), null, 1), 'application/json'); break;
    case 'csv': descargar('iajedrez-rastreo-metricas.csv', csv(), 'text/csv'); break;
    case 'borrar': if(confirm('¿Borrar todas las sesiones de rastreo guardadas en este navegador?')){ localStorage.removeItem(CLAVE); pantallaInicio(); } break;
  }
});
window.IAJ = window.IAJ || {};
window.IAJ.rastreo = {fijaciones, metricas, aoiEn, sesiones, csv, AOIS, TAREAS};
if(PRUEBA) pantallaPruebaInicio(); else pantallaInicio();
})();
