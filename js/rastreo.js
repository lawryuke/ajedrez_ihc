'use strict';
// Rastreo ocular para pruebas de usabilidad de IAjedrez (ver docs/RASTREO_OCULAR.md).
// Solo se activa con la URL:
//   ?rastreo          cámara web con WebGazer.js (se descarga al empezar; el video no sale del navegador)
//   ?rastreo=raton    simulación: la posición del ratón hace de mirada (para probar sin cámara)
//   ?rastreo=prueba   prueba de cámara: video, detección de la cara, distancia y punto de mirada en vivo (no graba)
// Registra la mirada durante cada tarea, detecta fijaciones (algoritmo I-DT), calcula métricas por área de
// interés (AOI), compara el tiempo y el camino con los esperados, y muestra mapa de calor y recorrido sobre la
// pantalla que vio la persona. Los datos quedan en este navegador y se exportan a JSON, CSV y PNG.
// Bibliotecas (se descargan al empezar): WebGazer.js (mirada), simpleheat (mapa de calor), modern-screenshot (pantallas).
(function(){
const param = new URLSearchParams(location.search).get('rastreo');
if(param === null) return;
const MODO = param === 'raton' ? 'raton' : 'camara';
const PRUEBA = param === 'prueba';
// Con &diagnostico se puede guardar el detalle de la calibración para revisar por qué falla la cámara.
const DIAGNOSTICO = PRUEBA || new URLSearchParams(location.search).has('diagnostico');
const WEBGAZER = 'https://cdn.jsdelivr.net/npm/webgazer@3.4.0/dist/webgazer.js';
const SIMPLEHEAT = 'https://cdn.jsdelivr.net/npm/simpleheat@1.0.0/simpleheat.js';
const CAPTURA = 'https://cdn.jsdelivr.net/npm/modern-screenshot@4.7.0/dist/index.js';
// La versión fácil (IAjedrez_facil.html) guarda sus sesiones aparte: así sus mapas y promedios no se mezclan con los de la original.
const FACIL = /facil/.test(location.pathname);
// Una interfaz puede traer su propia configuración (IAJ.rastreoCfg): áreas, tareas, panel y dónde guarda las sesiones.
// Así la v3 (IAjedrez_v3.html) se mide con sus propias áreas sin mezclar sus datos con las versiones anteriores.
const CFG = (window.IAJ && window.IAJ.rastreoCfg) || null;
const CLAVE = CFG ? CFG.clave : 'iaj-rastreo-sesiones-v2' + (FACIL ? '-facil' : '');
const HZ = 30;                                     // muestras por segundo
const TRAMO = 5000;                                // ms de cada tramo en la evolución temporal de una tarea
const IDT = MODO === 'raton' ? {disp: 50, min: 120} : {disp: 120, min: 150};   // dispersión (px) y duración mínima (ms)

// Áreas de interés. Se aceptan selectores de las dos versiones de la interfaz (v3 y v4); las que no existan se omiten.
// El orden importa: una mirada se asigna a la primera AOI (la más específica) que la contiene.
const AOIS = CFG ? [{id: 'consigna', nombre: 'Texto de la tarea', sel: ['#rastreo-ui .rz-barra']}, ...CFG.aois] : [
  {id: 'consigna',    nombre: 'Texto de la tarea',    sel: ['#rastreo-ui .rz-barra']},   // no es parte de IAjedrez: no entra en los mapas
  {id: 'pasos',       nombre: 'Pestañas / pasos',     sel: ['#view-tabs', '.pasos', ...(FACIL ? ['.rev-pie'] : [])]},   // en la versión fácil, .rev-pie es el botón «Siguiente»
  {id: 'explicacion', nombre: 'Explicación',          sel: ['.rev', '#revision .paso', '#revision .bienv']},
  {id: 'errores',     nombre: 'Lista de errores',     sel: ['.results-table', '.err-progress', '#errores']},
  {id: 'leyenda',     nombre: 'Leyenda de flechas',   sel: ['#arrow-legend', '#leyenda']},
  {id: 'probar',      nombre: 'Probar una idea',      sel: ['.exp-card', '.meta', '.deshacer']},
  {id: 'navegacion',  nombre: 'Navegación ‹ ›',       sel: ['.board-controls', '#nav']},
  {id: 'modo',        nombre: 'Barra sobre el tablero', sel: ['#modo']},
  {id: 'jugadores',   nombre: 'Jugadores y reloj',    sel: ['.fila-top .jugadores']},   // solo en la versión fácil
  {id: 'evaluacion',  nombre: 'Barra de evaluación',  sel: ['#ev-barra']},              // solo en la versión fácil
  {id: 'consulta',    nombre: 'Consulta / chat',      sel: ['#ask-form', '#chat']},
  {id: 'tablero',     nombre: 'Tablero',              sel: ['#board', '#tablero .tablero']},
  {id: 'jugadas',     nombre: 'Lista de jugadas',     sel: ['#tree', '#lista']},
  {id: 'grafica',     nombre: 'Gráfico de la partida', sel: ['#graf-wrap']},
  {id: 'respuestas',  nombre: 'Resto del panel',      sel: ['#results', '#revision']},
  {id: 'motor',       nombre: 'Estado del motor',     sel: ['#estado-motor']}
];
const NOMBRE_AOI = Object.fromEntries(AOIS.map(a => [a.id, a.nombre]));

// Las tres tareas del análisis jerárquico. `esperado` es lo que debería pasar si la interfaz se entiende:
//   segundos: tiempo que debería tomar la tarea (provisional: falta que el equipo haga las tareas y se mida)
//   camino: áreas que debería mirar, en orden
// `sub` son las subtareas del análisis jerárquico. Cada una termina cuando se cumple su condición `hasta`, y la última
// con «Terminé». Donde solo se lee o se mira no hay una acción que marque el cambio: esas subtareas van juntas.
// Las tareas sirven para cualquier partida: en la tarea 1 la persona elige uno de sus errores (R.error) y las
// tareas 2 y 3 empiezan ya en ese error. Una idea «en lugar de» esa jugada también se puede probar desde la
// posición anterior, llegando con ‹ o con la lista.
const esMio = i => i >= 0 && IAJ.app.errores().includes(i);
const enLugar = e => R.error !== null && (e.jugada === R.error || e.jugada === R.error - 1);
const TAREAS = CFG ? CFG.tareas : [
  {id: 't1', titulo: 'Tarea 1 · Revisar un error', texto: 'Elige un error tuyo. ¿Por qué estuvo mal?',
    esperado: {segundos: 60, camino: ['errores', 'explicacion', 'tablero']},
    sub: [{n: '1.1', txt: 'Elegir el error', hasta: e => esMio(e.jugada) && (e.tocado || e.paso !== 'que' || e.probando)},
      {n: '1.2 y 1.3', txt: 'Entender por qué estuvo mal'}]},
  {id: 't2', titulo: 'Tarea 2 · Comparar jugadas', texto: '¿Qué jugada era mejor que la tuya?',
    esperado: {segundos: 80, camino: ['pasos', 'explicacion', 'tablero']},
    sub: [{n: '2.1', txt: 'Abrir la mejor jugada o la comparación', hasta: e => e.jugada === R.error && (e.paso === 'comparar' || e.paso === 'mejor')},
      {n: '2.2', txt: 'Revisar las jugadas', hasta: e => e.jugada === R.error && (e.paso === 'comparar' || e.paso === 'mejor') && e.tarjeta},
      {n: '2.3 y 2.4', txt: 'Verlas en el tablero y decidir'}]},
  {id: 't3', titulo: 'Tarea 3 · Probar una idea', texto: 'Mueve otra pieza en lugar de tu error. ¿Qué hace el rival?',
    esperado: {segundos: 50, camino: ['pasos', 'tablero', 'explicacion']},
    sub: [{n: '3.1', txt: 'Preparar el tablero', hasta: e => e.jugada === R.error && e.paso === 'mejor' || enLugar(e) && e.probando},
      {n: '3.2', txt: 'Mover la pieza', hasta: e => enLugar(e) && e.movio},
      {n: '3.3', txt: 'Comprobar qué pasa'}]}
];

// ---------- Estado ----------
const R = {fase: 'inicio', participante: '', sesion: null, tarea: -1, grabando: false, inicio: 0, ultima: null, raton: null, timer: null, reloj: null, precision: null, rects: null, rectsT: 0, pantallas: [], vista: -1, vistaT: 0, guardando: null, error: null, ultimoMio: null};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sesiones = () => { try{ return JSON.parse(localStorage.getItem(CLAVE) || '[]'); }catch(e){ return []; } };
function guardarSesion(s){
  const l = sesiones().filter(x => x.id !== s.id);
  l.push(s);
  try{ localStorage.setItem(CLAVE, JSON.stringify(l)); }
  catch(e){ aviso('No hay espacio en el navegador: exporta los datos y borra sesiones antiguas.'); }
}

// ---------- AOI ----------
// Parte de un elemento que se ve: lo que queda oculto al desplazar su panel no cuenta.
function visible(el){
  const r = el.getBoundingClientRect(), caja = el.parentElement && el.parentElement.closest(DESPLAZABLES.join(','));
  if(!caja) return r;
  const c = caja.getBoundingClientRect();
  return {left: Math.max(r.left, c.left), right: Math.min(r.right, c.right), top: Math.max(r.top, c.top), bottom: Math.min(r.bottom, c.bottom)};
}
function rectsAOI(){
  const ahora = performance.now();
  if(R.rects && ahora - R.rectsT < 250) return R.rects;
  R.rects = AOIS.map(a => {
    const rs = a.sel.flatMap(s => [...document.querySelectorAll(s)]).map(visible).filter(r => r.right > r.left && r.bottom > r.top);
    return {id: a.id, rs};
  });
  R.rectsT = ahora;
  return R.rects;
}
function aoiEn(x, y){
  for(const a of rectsAOI()) if(a.rs.some(r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) return a.id;
  return x < 0 || y < 0 || x > innerWidth || y > innerHeight ? 'fuera' : 'otro';
}

// ---------- Almacén de lo que ocupa mucho (IndexedDB): pantallas y muestras de la mirada ----------
const db = new Promise((ok, mal) => { const r = indexedDB.open('iaj-rastreo', 1); r.onupgradeneeded = () => r.result.createObjectStore('cosas'); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
const enDB = async (modo, f) => { const d = await db; return new Promise((ok, mal) => { const r = f(d.transaction('cosas', modo).objectStore('cosas')); r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); }); };
const leer = k => enDB('readonly', o => o.get(k));
const escribir = (k, v) => enDB('readwrite', o => o.put(v, k));
const claves = pref => enDB('readonly', o => o.getAllKeys(IDBKeyRange.bound(pref, pref + '\uffff')));
const borrarDe = async pref => { for(const k of await claves(pref)) await enDB('readwrite', o => o.delete(k)); };

// ---------- Pantallas que vio la persona ----------
// Cada pestaña, jugada o desplazamiento del panel es una pantalla distinta. Durante la tarea solo se copia el HTML
// (unos 3 ms); la imagen se hace al terminar la sesión, porque tarda más de un segundo y congelaría la prueba.
const PANEL = CFG ? CFG.panel : '#revision';
const DESPLAZABLES = CFG ? CFG.desplazables : [PANEL, '#lista'];
function copiarPantalla(){
  const b = document.body.cloneNode(true);
  b.querySelectorAll('script, dialog, style, #rastreo-ui, #rz-video, [id^="webgazer"]').forEach(x => x.remove());
  return {html: b.innerHTML, scroll: DESPLAZABLES.map(q => (document.querySelector(q) || {}).scrollTop || 0)};
}
function verPantalla(){
  const ahora = performance.now();
  const v = IAJ.app.vista(), y = Math.round((document.querySelector(PANEL).scrollTop || 0) / 60);
  const clave = v.clave + '|' + y;
  let k = R.pantallas.findIndex(p => p.clave === clave);
  if(k < 0) k = R.pantallas.push({clave, nombre: v.nombre + (y ? ' · panel desplazado' : '')}) - 1;
  // Se actualiza cada medio segundo: Stockfish puede completar el texto sin que cambie la pantalla.
  if(k !== R.vista || ahora - R.vistaT > 500){ R.pantallas[k].copia = copiarPantalla(); R.vista = k; R.vistaT = ahora; }
  return k;
}
async function hacerImagen(copia, w, h){
  const f = document.createElement('iframe');
  f.style.cssText = `position:fixed;left:-99999px;top:0;border:0;width:${w}px;height:${h}px`;
  const css = [...document.querySelectorAll('head link[rel=stylesheet], head style')].map(x => x.outerHTML).join('');   // la v3 tiene sus estilos dentro del HTML
  f.srcdoc = `<!doctype html><html lang="es"><head><base href="${location.origin + location.pathname}">${css}</head><body>${copia.html}</body></html>`;
  try{
    await new Promise(ok => { f.onload = ok; document.body.appendChild(f); });
    const d = f.contentDocument;
    await d.fonts.ready;
    // La biblioteca no siempre respeta el desplazamiento: se sube el contenido con un margen.
    DESPLAZABLES.forEach((q, i) => {
      const el = d.querySelector(q);
      if(el && copia.scroll[i]){ el.style.overflow = 'hidden'; el.insertAdjacentHTML('afterbegin', `<div style="height:0;margin-bottom:${-copia.scroll[i]}px"></div>`); }
    });
    return await modernScreenshot.domToBlob(d.documentElement, {width: w, height: h, scale: Math.max(1, devicePixelRatio || 1), type: 'image/jpeg', quality: .88, backgroundColor: '#f3f6fb'});
  } finally { f.remove(); }
}
// Convierte en imagen las pantallas pendientes de una sesión. Si algo se interrumpe, se retoma al abrir los resultados.
async function hacerImagenes(id, avance){
  const s = sesiones().find(x => x.id === id), l = await claves(`html|${id}|`);
  for(let i = 0; i < l.length; i++){
    avance(i + 1, l.length);
    const copia = await leer(l[i]);
    try{ await escribir(l[i].replace('html|', 'img|'), await hacerImagen(copia, s.pantalla.w, s.pantalla.h)); }
    catch(e){ console.warn('No se pudo hacer la imagen de una pantalla', e); continue; }
    await enDB('readwrite', o => o.delete(l[i]));
  }
}

// ---------- Captura de la mirada ----------
function alMirar(x, y){
  if(x == null || y == null) return;
  R.ultima = {x, y, t: performance.now()};
  if(R.pruebaN) R.pruebaN();
  const p = $('rastreo-punto');
  if(p && R.fase === 'prueba'){ p.style.transform = `translate(${x}px,${y}px)`; }
  if(R.validando) R.validando.push([x, y]);
}
// Anota en qué momento termina cada subtarea. Si alguien se salta una, su tiempo queda en la siguiente.
function marcarSubtarea(){
  const t = R.sesion.tareas[R.tarea], sub = TAREAS[R.tarea].sub, e = {...IAJ.app.paso(), tarjeta: R.tarjeta};
  if(R.tarea === 0 && esMio(e.jugada)) R.ultimoMio = e.jugada;
  for(let k = sub.length - 2; k >= t.cortes.length; k--) if(sub[k].hasta(e)){
    while(t.cortes.length < k) t.cortes.push(null);
    t.cortes.push(Math.round(performance.now() - R.inicio));
    return;
  }
}
// Duración de cada subtarea (null: se la saltó o no llegó). Suman el tiempo total de la tarea.
function subtareas(t, sub){
  let desde = 0;
  return sub.map(({n, txt}, k) => {
    const fin = k < t.cortes.length ? t.cortes[k] : k === t.cortes.length ? t.fin : null;
    if(fin === null) return {n, txt, ms: null};
    const ms = fin - desde; desde = fin;
    return {n, txt, ms};
  });
}
function muestrear(){
  if(!R.grabando) return;
  marcarSubtarea();
  const v = verPantalla();
  if(!R.ultima) return;
  if(MODO === 'camara' && performance.now() - R.ultima.t > 500) return;   // sin cara detectada: no se inventan datos
  const tarea = R.sesion.tareas[R.tarea];
  const x = Math.round(R.ultima.x), y = Math.round(R.ultima.y);
  tarea.muestras.push([Math.round(performance.now() - R.inicio), x, y, aoiEn(x, y), v]);
}
function cargarScript(src){
  return new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No se pudo descargar ' + src.split('/npm/')[1].split('@')[0] + '. Revisa tu conexión.')); document.head.appendChild(s); });
}
let SimpleHeat = null;
async function cargarBibliotecas(){
  if(!window.modernScreenshot) await cargarScript(CAPTURA);
  if(!SimpleHeat) try{ SimpleHeat = (await import(SIMPLEHEAT)).default; }catch(e){ throw new Error('No se pudo descargar simpleheat. Revisa tu conexión.'); }
}
async function iniciarCaptura(){
  if(MODO === 'raton'){
    document.addEventListener('mousemove', e => alMirar(e.clientX, e.clientY), {passive: true});
    return;
  }
  if(!window.webgazer) await cargarScript(WEBGAZER);
  // WebGazer pone la cámara y la detección de la cara; la mirada la calcula mirada.js.
  // Más nitidez que la de fábrica (640×480): cada ojo ocupa más píxeles.
  webgazer.params.camConstraints = {video: {width: {ideal: 960}, height: {ideal: 720}, aspectRatio: {ideal: 4 / 3}, facingMode: 'user'}};
  webgazer.addRegressionModule('iaj', IAJ.mirada.Modulo);
  IAJ.mirada.usarIris();
  await webgazer.setRegression('iaj').setGazeListener(d => { if(d) alMirar(d.x, d.y); }).saveDataAcrossSessions(false).begin();
  const v = document.getElementById('webgazerVideoFeed'), c = document.getElementById('webgazerVideoContainer');
  if(v && v.videoWidth && c){
    const alto = Math.round(320 * v.videoHeight / v.videoWidth);
    c.style.height = alto + 'px'; webgazer.setVideoViewerSize(320, alto);
  }
  webgazer.showVideoPreview(true).showPredictionPoints(false);
}
const verVideo = v => { if(MODO === 'camara' && window.webgazer){ webgazer.showVideoPreview(v); webgazer.showFaceOverlay(v); webgazer.showFaceFeedbackBox(v); colocarVideo(v); } };

// ---------- Fijaciones (I-DT: dispersión + duración mínima) ----------
function fijaciones(muestras){
  const out = [], pts = muestras.filter(m => m[3] !== 'fuera');
  let i = 0;
  const disp = (a, b) => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for(let k = a; k <= b; k++){ const [, x, y] = pts[k]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return (x1 - x0) + (y1 - y0); };
  while(i < pts.length){
    let j = i;
    while(j + 1 < pts.length && pts[j + 1][0] - pts[i][0] < IDT.min) j++;
    if(j + 1 >= pts.length && pts[j][0] - pts[i][0] < IDT.min) break;
    // Si cambia la pantalla, empieza otra fijación: lo que se mira ya es otra cosa.
    const misma = k => pts[k][4] === pts[i][4];
    if(misma(j) && disp(i, j) <= IDT.disp){
      while(j + 1 < pts.length && misma(j + 1) && disp(i, j + 1) <= IDT.disp) j++;
      const grupo = pts.slice(i, j + 1);
      const cuenta = {};
      grupo.forEach(m => cuenta[m[3]] = (cuenta[m[3]] || 0) + 1);
      out.push({t: grupo[0][0], d: grupo[grupo.length - 1][0] - grupo[0][0] + Math.round(1000 / HZ),
        x: Math.round(grupo.reduce((s, m) => s + m[1], 0) / grupo.length), y: Math.round(grupo.reduce((s, m) => s + m[2], 0) / grupo.length),
        aoi: Object.keys(cuenta).sort((a, b) => cuenta[b] - cuenta[a])[0], v: grupo[0][4]});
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
    porAOI, recorrido
  };
  t.metricas.camino = camino(recorrido, t.esperado.camino);
}
// Compara lo que miró con el camino esperado. Un paso está bien si miró esa área después del paso anterior.
function camino(recorrido, esperado){
  let desde = 0;
  const pasos = esperado.map(a => {
    const k = recorrido.indexOf(a, desde);
    if(k >= 0){ desde = k + 1; return {a, estado: 'bien'}; }
    return {a, estado: recorrido.includes(a) ? 'desorden' : 'no'};
  });
  return {pasos, bien: pasos.filter(p => p.estado === 'bien').length, extra: [...new Set(recorrido)].filter(a => a !== 'consigna' && !esperado.includes(a))};
}

// Evolución temporal: qué áreas miró y dónde hizo clic en cada tramo de la tarea.
// Una fijación que cruza dos tramos reparte su duración entre ambos.
function tramos(t){
  const dur = t.metricas ? t.metricas.duracion : t.fin || 0;
  const n = Math.max(1, Math.ceil((dur - 250) / TRAMO));   // un resto de menos de 250 ms se suma al último tramo
  return Array.from({length: n}, (_, k) => {
    const ini = k * TRAMO, fin = k === n - 1 ? dur : ini + TRAMO, areas = {};
    (t.fijaciones || []).forEach(f => {
      const d = Math.min(fin, f.t + f.d) - Math.max(ini, f.t);
      if(d > 0) areas[f.aoi] = (areas[f.aoi] || 0) + d;
    });
    return {ini, fin, areas: Object.entries(areas).sort((a, b) => b[1] - a[1]), clics: (t.clics || []).filter(c => c[0] >= ini && (c[0] < fin || fin === dur))};
  });
}

// ---------- Interfaz del rastreo ----------
const $ = id => document.getElementById(id);
function aviso(t){ const a = $('rastreo-aviso'); if(a){ a.textContent = t; a.hidden = !t; } }
document.head.insertAdjacentHTML('beforeend', `<style>
#rastreo-ui{position:fixed;inset:0;pointer-events:none;z-index:2147483000;font:14px/1.45 Inter,system-ui,sans-serif;color:#15233a}
#rastreo-ui *{box-sizing:border-box}
#rastreo-ui button{font:inherit;cursor:pointer}
.rz-capa{position:fixed;inset:0;background:#f5f7fb;pointer-events:auto;display:flex;align-items:center;justify-content:center;padding:20px;overflow:auto}
.rz-capa:has(.rz-res){align-items:flex-start}
.rz-tarjeta{background:#fff;border:1px solid #dfe5ed;border-radius:16px;box-shadow:0 20px 60px #0b1c3526;padding:24px;max-width:620px;width:100%;display:flex;flex-direction:column;gap:12px}
.rz-tarjeta h2{margin:0;font-size:20px}.rz-tarjeta p{margin:0}
.rz-sub{color:#5d6d83;font-size:13px}
.rz-prim{border:0;background:#1d5fd6;color:#fff;border-radius:10px;padding:10px 16px;font-weight:700}
.rz-prim:disabled{opacity:.45;cursor:not-allowed}
.rz-sec{border:1px solid #d3dbe6;background:#fff;border-radius:10px;padding:9px 14px;font-weight:600}
.rz-fila{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.rz-partida{display:flex;flex-direction:column;gap:6px;background:#f5f8fc;border-radius:10px;padding:10px 12px}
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
.rz-tabla td.num{font-variant-numeric:tabular-nums}
.rz-res{max-width:980px}
.rz-tarea{border:1px solid #e2e7ef;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:8px}
.rz-chip{display:inline-block;background:#eaf1fe;color:#1446a8;border-radius:7px;padding:1px 7px;font-size:12px;margin:1px}
.rz-si{color:#166534}.rz-no{color:#b3261e}.rz-medio{color:#8a5a00}
.rz-chip.rz-si{background:#e7f6ec}.rz-chip.rz-no{background:#fdecea}.rz-chip.rz-medio{background:#fff3d6}
.rz-visor{flex-direction:column;align-items:stretch;justify-content:flex-start;gap:10px;padding:10px 14px;background:#dfe5ed}
.rz-visor-barra{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.rz-visor-barra [aria-pressed="true"]{background:#162c4e;color:#fff;border-color:#162c4e}
.rz-visor-img{flex:1;min-height:0;display:flex;justify-content:center}
.rz-visor-img canvas{max-width:100%;max-height:100%;object-fit:contain;border-radius:8px}
#rastreo-aviso{color:#c0362c;font-size:13px}
#webgazerVideoContainer{z-index:2147483600 !important;left:var(--rz-vx,30%) !important;top:var(--rz-vy,80%) !important;transform:translate(-50%,-50%) scale(var(--rz-ve,1));border-radius:10px;overflow:hidden;box-shadow:0 6px 20px #0004;pointer-events:none}
#rz-video{position:fixed;z-index:2147483601;left:var(--rz-vx);top:var(--rz-vy);transform:translate(-50%,-50%);cursor:move;touch-action:none}
#rz-video[hidden]{display:none}
#rz-video button{position:absolute;top:3px;right:3px;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:#15233acc;color:#fff;font:700 16px/1 system-ui,sans-serif;cursor:pointer}
.rz-guia.rz-breve>:not(#rz-cal-n){display:none}
.rz-punto.rz-aprende{animation:rz-aprende 1.2s ease-out forwards}
@keyframes rz-aprende{from{transform:scale(1.5)}to{transform:scale(.55)}}
</style>`);
document.body.insertAdjacentHTML('beforeend', '<div id="rastreo-ui" aria-live="polite"></div>');
const UI = $('rastreo-ui');

// Video de la cámara: se arrastra y se achica. Cada pantalla recuerda cómo quedó, para que salga igual con todos.
const CLAVE_VIDEO = 'iaj-rastreo-video';
document.body.insertAdjacentHTML('beforeend', '<div id="rz-video" title="Arrastra para mover el video" hidden><button type="button" data-video></button></div>');
const ASA = $('rz-video');
let VID = {};
try{ VID = JSON.parse(localStorage.getItem(CLAVE_VIDEO)) || {}; }catch(e){}
const videoDe = () => R.fase === 'calibracion' ? 'calibracion' : 'prueba';
function colocarVideo(visible = !ASA.hidden){
  const c = $('webgazerVideoContainer');
  ASA.hidden = !visible || !c;
  if(ASA.hidden) return;
  const cal = videoDe() === 'calibracion', v = VID[videoDe()] || {x: cal ? .5 : .3, y: cal ? .7 : 1};
  const e = v.mini ? .3 : cal ? .75 : 1, w = c.offsetWidth * e, h = c.offsetHeight * e, m = 8;
  const x = Math.min(innerWidth - w / 2 - m, Math.max(w / 2 + m, v.x * innerWidth));
  const y = Math.min(innerHeight - h / 2 - m, Math.max(h / 2 + m, v.y * innerHeight));
  const raiz = document.documentElement.style;
  raiz.setProperty('--rz-vx', x + 'px'); raiz.setProperty('--rz-vy', y + 'px'); raiz.setProperty('--rz-ve', e);
  ASA.style.width = w + 'px'; ASA.style.height = h + 'px';
  const b = ASA.firstElementChild;
  b.textContent = v.mini ? '+' : '–';
  b.title = v.mini ? 'Agrandar el video' : 'Achicar el video';
  b.setAttribute('aria-label', b.title);
  return {...v, px: x, py: y};
}
function guardarVideo(cambio){
  const v = colocarVideo();
  if(!v) return;
  VID[videoDe()] = {x: v.px / innerWidth, y: v.py / innerHeight, mini: !!v.mini, ...cambio};
  try{ localStorage.setItem(CLAVE_VIDEO, JSON.stringify(VID)); }catch(e){}
  colocarVideo();
}
ASA.addEventListener('pointerdown', e => {
  if(e.button || e.target.closest('button')) return;
  const v = colocarVideo(), dx = e.clientX - v.px, dy = e.clientY - v.py;
  ASA.setPointerCapture(e.pointerId);
  const mover = m => guardarVideo({x: (m.clientX - dx) / innerWidth, y: (m.clientY - dy) / innerHeight});
  const fin = () => { ASA.removeEventListener('pointermove', mover); guardarVideo({}); };
  ASA.addEventListener('pointermove', mover);
  ASA.addEventListener('lostpointercapture', fin, {once: true});
});
addEventListener('resize', () => colocarVideo());
// WebGazer aprende de cada clic y movimiento del ratón: los que se hacen sobre el video no deben contar.
['click', 'mousemove'].forEach(tipo => addEventListener(tipo, e => {
  if(!(e.target instanceof Element) || !e.target.closest('#rz-video')) return;
  e.stopPropagation();
  if(tipo === 'click' && e.target.closest('[data-video]')) guardarVideo({mini: !(VID[videoDe()] || {}).mini});
}, true));

function pintar(html){ UI.innerHTML = html; }

// Clip corto de la cámara al empezar la primera tarea, solo si la persona marcó que acepta. Se queda en este navegador.
const CLIP_S = 5;
function grabarClip(){
  const v = document.getElementById('webgazerVideoFeed'), s = R.sesion;
  if(!R.clip || !v || !v.srcObject || !window.MediaRecorder) return;
  try{
    const tipo = ['video/mp4;codecs=avc1.42E01E', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)), partes = [];
    const g = new MediaRecorder(new MediaStream(v.srcObject.getVideoTracks()), {mimeType: tipo, videoBitsPerSecond: 1500000});
    g.ondataavailable = e => { if(e.data.size) partes.push(e.data); };
    g.onstop = async () => {
      if(!partes.length) return;
      await escribir(`clip|${s.id}|`, new Blob(partes, {type: tipo.split(';')[0]}));
      s.clip = tipo.includes('mp4') ? 'mp4' : 'webm';
      if(sesiones().some(x => x.id === s.id)) guardarSesion(s);
    };
    g.start();
    setTimeout(() => { if(g.state !== 'inactive') g.stop(); }, CLIP_S * 1000);
  }catch(e){ console.warn('No se pudo guardar el clip.', e); }
}
// Con ?rastreo&propia: la persona juega en Lichess y aquí se pega el link de esa partida.
const ES_MAQUINA = /lichess ai|stockfish|computer|level \d/i;
function htmlPartidaPropia(){
  const P = IAJ.partida, hay = !P.ejemplo;
  return `<div class="rz-partida">
    <p class="rz-sub">${hay ? `Partida cargada: <b>${esc(P.blancas)}</b> contra <b>${esc(P.negras)}</b> · juegas con <b>${P.color === 'w' ? 'blancas' : 'negras'}</b>. Si es de otra persona, pega el link nuevo.` : '<b>Primero carga la partida</b> que la persona jugó en Lichess.'}</p>
    <label class="rz-sub" for="rz-link">Link de la partida en Lichess</label>
    <div class="rz-fila"><input id="rz-link" class="rz-campo" style="flex:1" placeholder="https://lichess.org/…">
      <select id="rz-color" class="rz-campo" style="width:auto"><option value="">Color: detectar</option><option value="w">Jugó con blancas</option><option value="b">Jugó con negras</option></select>
      <button class="rz-sec" data-rz="cargar-partida">Cargar</button></div>
  </div>`;
}
async function cargarPartidaPropia(b){
  const link = IAJ.importar.idLichess($('rz-link').value);
  if(!link){ aviso('Pega el link de una partida de Lichess.'); return; }
  b.disabled = true; aviso('Trayendo la partida de Lichess…');
  try{
    const [p] = await IAJ.importar.lichessPartida(link);
    IAJ.partida.leerPGN(p.pgn);
    const color = $('rz-color').value || p.color || (ES_MAQUINA.test(p.negras) ? 'w' : ES_MAQUINA.test(p.blancas) ? 'b' : '');
    if(!color){ aviso('No se pudo saber con qué color jugó: elígelo en la lista.'); b.disabled = false; return; }
    localStorage.setItem(IAJ.partida.CLAVE, JSON.stringify({pgn: p.pgn, color, fuente: 'Lichess', url: p.url}));
    location.reload();
  }catch(err){ aviso((err && err.message) || 'No se pudo traer la partida.'); b.disabled = false; }
}
function pantallaInicio(){
  R.fase = 'inicio';
  const n = sesiones().length;
  pintar(`<div class="rz-capa"><div class="rz-tarjeta">
    <h2>Prueba de rastreo ocular</h2>
    <p>Vamos a registrar <b>dónde miras</b> mientras haces ${TAREAS.length} tareas cortas en IAjedrez, ${IAJ.partida.propia ? 'con <b>la partida que acabas de jugar</b>' : 'con una partida de ejemplo'}. No hay respuestas correctas: evaluamos la interfaz, no a ti.</p>
    <p class="rz-sub">${MODO === 'camara'
      ? 'Se usa tu cámara web con WebGazer.js. <b>El video se procesa en este navegador y no se envía</b>: solo se guardan coordenadas de la mirada, salvo que aceptes el clip de abajo. Siéntate a la distancia habitual, con buena luz de frente y sin moverte mucho.'
      : 'Modo simulación: la posición del ratón hace de mirada. Sirve para probar el procedimiento sin cámara.'}</p>
    ${IAJ.partida.propia ? htmlPartidaPropia() : ''}
    <label class="rz-sub" for="rz-part">Código del participante (sin nombre real)</label>
    <input id="rz-part" class="rz-campo" placeholder="Ej.: P01" maxlength="20" value="${esc(R.participante || 'P' + String(n + 1).padStart(2, '0'))}">
    <label class="rz-check"><input type="checkbox" id="rz-ok"> Acepto participar. Puedo detener la prueba cuando quiera y mis datos son anónimos.</label>
    ${MODO === 'camara' ? `<label class="rz-check"><input type="checkbox" id="rz-clip"> Opcional: acepto que se guarde un clip de ${CLIP_S} segundos de mi cara, sin sonido, como prueba de que participé. Solo para el curso.</label>` : ''}
    <p id="rastreo-aviso" hidden></p>
    <div class="rz-fila"><button class="rz-prim" data-rz="empezar" disabled>${MODO === 'camara' ? 'Encender cámara y calibrar' : 'Empezar'}</button>
      ${n ? `<button class="rz-sec" data-rz="resultados">Ver resultados guardados (${n})</button>` : ''}
      <button class="rz-sec" data-rz="salir">Salir sin grabar</button></div>
  </div></div>`);
  const puede = () => $('rz-ok').checked && !(IAJ.partida.propia && IAJ.partida.ejemplo);
  $('rz-ok').addEventListener('change', () => { UI.querySelector('[data-rz="empezar"]').disabled = !puede(); });
}

// Calibración: 13 puntos, de uno en uno. Con un clic empieza a aprender, mientras la persona sigue mirando el punto.
const PUNTOS = [[50,50],[5,7],[50,7],[95,7],[73,28],[27,28],[5,50],[95,50],[73,72],[27,72],[5,93],[50,93],[95,93]];
const esperar = ms => new Promise(ok => setTimeout(ok, ms));
function pantallaCalibracion(){
  R.fase = 'calibracion'; R.calibrado = false; R.cal = 0; R.calOcupado = false;
  IAJ.mirada.otraVez();
  if(DIAGNOSTICO) IAJ.mirada.diagnosticar();
  pintar(`<div class="rz-capa" style="background:#fff"></div>
    <div class="rz-guia" style="top:30%"><h2 style="margin:0 0 6px">Calibración</h2><p>Haz <b>un clic</b> en el punto rojo y <b>sigue mirándolo</b> hasta que pase al siguiente.</p><p class="rz-sub">No muevas la cabeza. Comprueba en el video que tu cara se ve dentro del recuadro.</p><p class="rz-sub" id="rz-cal-n" aria-live="polite"></p></div>
    <button class="rz-punto" data-cal></button>`);
  colocarVideo(MODO === 'camara' && !!window.webgazer);
  ponerPunto();
}
function ponerPunto(){
  const b = UI.querySelector('[data-cal]'), [x, y] = PUNTOS[R.cal];
  b.classList.remove('rz-aprende'); b.style.left = x + '%'; b.style.top = y + '%';
  b.setAttribute('aria-label', `Punto ${R.cal + 1} de ${PUNTOS.length}`);
  $('rz-cal-n').textContent = `Punto ${R.cal + 1} de ${PUNTOS.length}`;
}
async function aprenderPunto(b){
  if(R.calOcupado) return;
  R.calOcupado = true;
  const k = R.cal, [x, y] = PUNTOS[k], m = IAJ.mirada, vigente = () => R.fase === 'calibracion' && b.isConnected;
  // La explicación y el video se van con el primer clic: a partir de ahí solo distraen.
  if(!ASA.hidden) verVideo(false);
  UI.querySelector('.rz-guia').classList.add('rz-breve');
  b.classList.add('rz-aprende');
  await esperar(150);
  m.tomar(x / 100 * innerWidth, y / 100 * innerHeight, k);
  const desde = performance.now();
  while(performance.now() - desde < 2600 && (performance.now() - desde < 1100 || m.cuantas(k) < 10)) await esperar(50);
  m.soltar();
  if(!vigente()) return;
  R.calOcupado = false;
  if(m.cuantas(k) < 4){
    m.descartar(k); ponerPunto(); verVideo(true);
    $('rz-cal-n').textContent = 'No se vio bien tu cara. Acomódate y haz clic otra vez en el mismo punto.';
    return;
  }
  if(++R.cal < PUNTOS.length){ ponerPunto(); return; }
  b.remove(); $('rz-cal-n').textContent = 'Calculando…';
  await esperar(60);
  const modelo = m.aprender();
  if(!modelo){ pantallaCalibracion(); $('rz-cal-n').textContent = 'No salió bien. Vamos otra vez.'; return; }
  R.calibrado = true;
  PRUEBA ? pantallaPrueba() : pantallaValidacion();
}
// Comprobación: 5 puntos que el modelo no conoce, sobre las zonas que importan (tablero, panel y lista).
const COMPROBAR = [[50,35],[84,40],[84,75],[14,60],[40,70]];
async function pantallaValidacion(){
  R.fase = 'validacion';
  pintar(`<div class="rz-capa" style="background:#fff"></div>
    <div class="rz-guia"><h2 style="margin:0 0 6px">Comprobación</h2><p>Van a salir 5 puntos azules. <b>Solo míralos</b>, sin hacer clic y sin mover la cabeza.</p></div>`);
  verVideo(false);
  const guia = UI.querySelector('.rz-guia'), vigente = () => R.fase === 'validacion' && guia.isConnected, m = IAJ.mirada;
  await esperar(3500);
  if(!vigente()) return;
  guia.style.visibility = 'hidden';
  guia.insertAdjacentHTML('afterend', '<span class="rz-punto" style="background:#1d5fd6;box-shadow:0 0 0 2px #1d5fd6"></span>');
  const b = UI.querySelector('span.rz-punto'), errores = [];
  for(const [k, [px, py]] of COMPROBAR.entries()){
    b.style.left = px + '%'; b.style.top = py + '%';
    const x = px / 100 * innerWidth, y = py / 100 * innerHeight;
    await esperar(1000);
    if(!vigente()) return;
    R.validando = []; m.tomar(x, y, 'c' + k);
    await esperar(1300);
    const v = R.validando; R.validando = null; m.soltar();
    if(!vigente()) return;
    if(v.length) errores.push(v.reduce((s, [a, c]) => s + Math.hypot(a - x, c - y), 0) / v.length);
  }
  R.precision = errores.length >= 3 ? Math.round(errores.reduce((a, v) => a + v, 0) / errores.length) : null;
  R.diagnostico = DIAGNOSTICO ? {error: R.precision, errores, pantalla: [innerWidth, innerHeight], ...IAJ.mirada.diagnostico()} : null;
  // El error ya está medido: ahora estos 5 puntos también sirven para aprender.
  guia.innerHTML = '<p>Calculando…</p>'; guia.style.visibility = ''; b.remove();
  await esperar(60);
  if(!vigente()) return;
  m.aprender();
  pantallaPrecision();
}
function pantallaPrecision(){
  const p = R.precision;
  const nivel = p === null ? 'sin datos (no se detectó tu cara)' : p < 120 ? 'buena' : p < 220 ? 'regular' : 'baja';
  pintar(`<div class="rz-capa"><div class="rz-tarjeta">
    <h2>Precisión ${esc(nivel)}</h2>
    <p>${p === null ? 'No llegaron datos de la mirada. Revisa la luz y que tu cara se vea en el video.' : `El error medio fue de <b>${p} px</b> en una pantalla de ${innerWidth}×${innerHeight}. ${p < 220 ? 'Alcanza para las áreas grandes de IAjedrez (tablero, panel, lista).' : 'Conviene recalibrar antes de seguir.'}`}</p>
    <div class="rz-fila">${PRUEBA ? '<button class="rz-sec" data-rz="prueba">Volver a la prueba de cámara</button>' : `<button class="rz-prim" data-rz="tareas" ${p === null ? 'disabled' : ''}>Empezar las tareas</button>`}${DIAGNOSTICO ? '<button class="rz-sec" data-rz="diagnostico">Guardar diagnóstico</button>' : ''}<button class="rz-sec" data-rz="recalibrar">Recalibrar</button></div>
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
  const ancho = (x1 - x0) / (v.videoHeight * 4 / 3), cx = (x0 + x1) / 2 / v.videoWidth, cy = (y0 + y1) / 2 / v.videoHeight;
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
    pantalla: {w: innerWidth, h: innerHeight}, precision: R.precision, pagina: location.pathname, tareas: [],
    partida: IAJ.partida.ejemplo ? {propia: false} : {propia: true, url: IAJ.partida.url, color: IAJ.partida.color, pgn: IAJ.partida.pgn}, error: null};
  R.error = null; R.ultimoMio = null;
}
// Cada tarea empieza igual para todos: análisis terminado y la app en su estado inicial. La 1 abre el primer error
// de la persona; la 2 y la 3, el error que eligió en la 1.
function empezarEnError(){
  IAJ.app.reiniciar(R.tarea);
  if(R.tarea > 0 && R.error !== null) IAJ.app.ir(R.error, R.tarea);
}
function siguienteTarea(){
  R.tarea++;
  if(R.tarea >= TAREAS.length){ terminar(); return; }
  const T = TAREAS[R.tarea];
  R.fase = 'tarea-lista';
  empezarEnError();
  pintar(`<div class="rz-barra"><div><b>${esc(T.titulo)} · ${R.tarea + 1} de ${TAREAS.length}</b>${esc(T.texto)}</div><button class="rz-prim" data-rz="iniciar" disabled>Preparando…</button></div>`);
  const b = UI.querySelector('[data-rz="iniciar"]');
  const listo = () => { if(!b.isConnected) return;
    if(!IAJ.app.listo()){ setTimeout(listo, 300); return; }
    if(!IAJ.app.errores().length){ b.textContent = 'Esta partida no tiene errores tuyos: juega otra'; return; }
    if(R.tarea > 0 && R.error !== null) IAJ.app.ir(R.error, R.tarea);
    b.disabled = false; b.textContent = 'Empezar'; };
  listo();
}
function iniciarTarea(){
  const T = TAREAS[R.tarea];
  const t = {id: T.id, titulo: T.titulo, texto: T.texto, esperado: T.esperado, muestras: [], clics: [], cortes: [], seq: null, comentario: ''};
  R.sesion.tareas[R.tarea] = t;
  empezarEnError();
  R.pantallas = []; R.vista = -1; R.tarjeta = false;
  R.inicio = performance.now(); t.inicioRel = 0; R.grabando = true;
  R.timer = setInterval(muestrear, 1000 / HZ);
  R.fase = 'tarea';
  if(R.tarea === 0) grabarClip();
  pintar(`<div class="rz-barra"><div><b>${esc(T.titulo)} · ${R.tarea + 1} de ${TAREAS.length}</b>${esc(T.texto)}</div><span class="rz-rec"><i></i><span id="rz-reloj">0:00</span></span><button class="rz-prim" data-rz="termine">Terminé</button></div>`);
  R.reloj = setInterval(() => { const s = Math.floor((performance.now() - R.inicio) / 1000); const r = $('rz-reloj'); if(r) r.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 500);
}
function detenerTarea(){
  R.grabando = false; clearInterval(R.timer); clearInterval(R.reloj);
  const t = R.sesion.tareas[R.tarea], id = R.sesion.id, pantallas = R.pantallas;
  t.fin = Math.round(performance.now() - R.inicio);
  marcarSubtarea();
  if(R.tarea === 0){
    const j = IAJ.app.paso().jugada;
    R.error = esMio(j) ? j : R.ultimoMio !== null ? R.ultimoMio : IAJ.app.errores()[0];
    R.sesion.error = R.error;
  }
  t.subtareas = subtareas(t, TAREAS[R.tarea].sub);
  metricas(t);
  // Solo se guardan las pantallas en las que la persona se detuvo a mirar.
  const vistas = new Set(t.fijaciones.map(f => f.v));
  t.pantallas = pantallas.map((p, k) => ({clave: p.clave, nombre: p.nombre, ms: t.fijaciones.filter(f => f.v === k).reduce((s, f) => s + f.d, 0)}));
  const muestras = t.muestras; delete t.muestras;
  guardarSesion(R.sesion);
  pantallaSEQ();
  R.guardando = (async () => {
    await escribir(`muestras|${id}|${t.id}`, muestras);
    for(const k of vistas) await escribir(`html|${id}|${t.id}|${k}`, pantallas[k].copia);
  })().catch(e => console.warn('No se pudieron guardar las pantallas', e));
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
async function terminar(){
  R.fase = 'fin';
  R.sesion.terminada = true;
  guardarSesion(R.sesion);
  if(MODO === 'camara' && window.webgazer){ try{ webgazer.end(); }catch(e){} }
  await R.guardando;
  await abrirResultados(R.sesion.id);
}
// Antes de mostrar los resultados se terminan las imágenes pendientes.
async function abrirResultados(id){
  try{
    await cargarBibliotecas();
    for(const s of sesiones()) await hacerImagenes(s.id, (k, n) => pintar(`<div class="rz-capa"><div class="rz-tarjeta"><h2>¡Gracias! Ya terminaste.</h2><p class="rz-sub">Guardando las pantallas… ${k} de ${n}</p></div></div>`));
  }catch(e){ console.warn(e); }
  pantallaResultados(id);
}

// ---------- Resultados ----------
const ms = v => v === undefined || v === null ? '—' : v >= 1000 ? (v / 1000).toFixed(1) + ' s' : v + ' ms';
function tablaTarea(t){
  const m = t.metricas || {porAOI: {}};
  const filas = AOIS.filter(a => m.porAOI[a.id] || t.esperado.camino.includes(a.id)).map(a => {
    const x = m.porAOI[a.id];
    return `<tr class="${t.esperado.camino.includes(a.id) ? 'obj' : ''}"><td>${esc(a.nombre)}${t.esperado.camino.includes(a.id) ? ' ★' : ''}</td><td class="num">${x ? ms(x.ttff) : 'no la miró'}</td><td class="num">${x ? x.antes : '—'}</td><td class="num">${x ? x.n : 0}</td><td class="num">${x ? ms(x.permanencia) : '—'}</td><td class="num">${x ? x.visitas : 0}</td></tr>`;
  }).join('');
  return `<table class="rz-tabla"><thead><tr><th>Área (★ = parte del camino esperado)</th><th>1.ª fijación</th><th>Fijaciones antes</th><th>Fijaciones</th><th>Permanencia</th><th>Visitas</th></tr></thead><tbody>${filas}</tbody></table>`;
}
const nombreArea = a => NOMBRE_AOI[a] || (a === 'otro' ? 'Fuera de las áreas' : a);
function tablaTramos(t, idSesion, k){
  const filas = tramos(t).map((r, i) => `<tr><td>${r.ini / 1000}–${Math.round(r.fin / 1000)} s</td>
    <td>${r.areas.length ? r.areas.map(([a, d]) => `<span class="rz-chip">${esc(nombreArea(a))} ${(d / 1000).toFixed(1)} s</span>`).join(' ') : 'sin fijaciones'}</td>
    <td>${r.clics.length ? r.clics.map(c => esc(c[4])).join(' → ') : '—'}</td>
    <td><button class="rz-sec" style="padding:3px 9px" data-ver="recorrido" data-s="${idSesion}" data-t="${k}" data-tramo="${i}">Ver</button></td></tr>`).join('');
  return `<details><summary class="rz-sub" style="cursor:pointer">Evolución en el tiempo (tramos de ${TRAMO / 1000} s)</summary>
    <table class="rz-tabla"><thead><tr><th>Tramo</th><th>Qué miró</th><th>Qué hizo (clics)</th><th>Recorrido</th></tr></thead><tbody>${filas}</tbody></table></details>`;
}
const seg = v => Math.round(v / 1000) + ' s';
const dif = (real, esp) => { const d = Math.round(real / 1000 - esp); return d <= 0 ? '<span class="rz-si">dentro de lo esperado</span>' : `<span class="rz-no">${d} s más de lo esperado</span>`; };
const seg1 = v => v === null || v === undefined ? '—' : (v / 1000).toFixed(1) + ' s';
const htmlSub = t => t.subtareas ? `<div class="rz-sub">Subtareas: ${t.subtareas.map(x => `<span class="rz-chip">${esc(x.n)} ${esc(x.txt)}: <b>${x.ms === null ? 'no la hizo aparte' : seg1(x.ms)}</b></span>`).join(' → ')}</div>` : '';
const ESTADO = {bien: ['rz-si', '✓', 'La miró en el orden esperado'], desorden: ['rz-medio', '↕', 'La miró, pero no en ese orden'], no: ['rz-no', '✗', 'No la miró']};
function htmlCamino(c){
  return `<div class="rz-sub">Camino esperado: ${c.pasos.map(p => `<span class="rz-chip ${ESTADO[p.estado][0]}" title="${ESTADO[p.estado][2]}">${ESTADO[p.estado][1]} ${esc(nombreArea(p.a))}</span>`).join(' → ')}
    ${c.extra.length ? `<br>También miró: ${c.extra.map(a => esc(nombreArea(a))).join(', ')}` : ''}</div>`;
}
function pantallaResultados(idSesion){
  R.fase = 'resultados';
  const l = sesiones();
  const s = l.find(x => x.id === idSesion) || l[l.length - 1];
  const otras = l.filter(x => x !== s), grupo = s ? l.filter(x => x.modo === s.modo) : [];
  pintar(`<div class="rz-capa"><div class="rz-tarjeta rz-res">
    <div class="rz-fila" style="justify-content:space-between"><h2>Resultados · ${esc(s ? s.participante : '')}</h2><button class="rz-sec" data-rz="cerrar">Volver a IAjedrez</button></div>
    ${s ? `<p class="rz-sub">${esc(new Date(s.fecha).toLocaleString('es'))} · ${s.modo === 'camara' ? 'cámara web' : 'simulación con ratón'} · pantalla ${s.pantalla.w}×${s.pantalla.h}${s.precision !== null && s.precision !== undefined ? ` · precisión ≈ ${s.precision} px` : ''}</p>
    ${s.tareas.filter(Boolean).map((t, k) => `<section class="rz-tarea">
      <div class="rz-fila" style="justify-content:space-between"><b>${esc(t.titulo)}</b><span class="rz-sub">${t.metricas ? `<b>${seg(t.metricas.duracion)}</b> (esperado ${t.esperado.segundos} s: ${dif(t.metricas.duracion, t.esperado.segundos)}) · ${t.metricas.fijaciones} fijaciones (media ${ms(t.metricas.fijMedia)}) · ${t.metricas.clics} clics` : ''}${t.seq ? ` · facilidad ${t.seq}/7` : ''}</span></div>
      ${htmlSub(t)}
      ${t.metricas ? htmlCamino(t.metricas.camino) : ''}
      ${tablaTarea(t)}
      ${tablaTramos(t, s.id, k)}
      ${t.comentario ? `<div class="rz-sub"><b>Comentario:</b> ${esc(t.comentario)}</div>` : ''}
      <div class="rz-fila"><button class="rz-sec" data-ver="calor" data-s="${s.id}" data-t="${k}">Ver mapa de calor</button><button class="rz-sec" data-ver="recorrido" data-s="${s.id}" data-t="${k}">Ver recorrido</button></div>
    </section>`).join('')}` : '<p>No hay sesiones guardadas.</p>'}
    ${grupo.length > 1 ? resumenGrupo(grupo) : ''}
    <div class="rz-fila">
      <button class="rz-prim" data-rz="imagenes">Descargar todos los mapas (PNG)</button>${s && s.clip ? `<button class="rz-sec" data-rz="clip" data-s="${s.id}">Descargar clip de la cámara</button>` : ''}<button class="rz-sec" data-rz="csv-tiempos">Exportar tiempos (CSV)</button><button class="rz-sec" data-rz="json">Copia de todo (JSON)</button><button class="rz-sec" data-rz="csv">Exportar métricas (CSV)</button><button class="rz-sec" data-rz="csv-tramos">Exportar tramos (CSV)</button>
      ${otras.length ? `<select class="rz-campo" style="width:auto" id="rz-otra"><option value="">Ver otra sesión…</option>${otras.map(o => `<option value="${o.id}">${esc(o.participante)} · ${esc(new Date(o.fecha).toLocaleDateString('es'))}</option>`).join('')}</select>` : ''}
      <button class="rz-sec" data-rz="nueva">Nuevo participante</button>${s ? `<button class="rz-sec" data-rz="borrar-una" data-s="${s.id}">Borrar esta sesión</button>` : ''}<button class="rz-sec" data-rz="borrar">Borrar todo</button>
    </div>
    <p id="rastreo-aviso" hidden></p>
    <p class="rz-sub">Los mapas se dibujan sobre la pantalla que vio cada persona. La cámara web es aproximada: indica la zona, no la palabra. Mirar no es entender: compara con el tiempo y la facilidad declarada.</p>
  </div></div>`);
  const sel = $('rz-otra');
  if(sel) sel.addEventListener('change', e => { if(e.target.value) pantallaResultados(e.target.value); });
}
// Comparación entre participantes: tiempo de cada uno, camino esperado y mapa de calor del grupo.
function resumenGrupo(l){
  const datos = TAREAS.map(T => ({T, ts: l.map(s => s.tareas.find(t => t && t.id === T.id && t.metricas) || null)}));
  const prom = v => v.reduce((a, b) => a + b, 0) / v.length;
  const tiempos = datos.map(({T, ts}) => {
    const v = ts.filter(Boolean).map(t => t.metricas.duracion), seq = ts.filter(t => t && t.seq).map(t => t.seq);
    const bien = x => x / 1000 <= T.esperado.segundos;
    return `<tr><td>${esc(T.titulo)}</td><td class="num">${T.esperado.segundos} s</td>${ts.map(t => t ? `<td class="num ${bien(t.metricas.duracion) ? 'rz-si' : 'rz-no'}">${seg(t.metricas.duracion)}</td>` : '<td class="num">—</td>').join('')}<td class="num"><b>${v.length ? seg(prom(v)) : '—'}</b></td><td class="num">${v.filter(bien).length} de ${v.length}</td><td class="num">${seq.length ? prom(seq).toFixed(1) : '—'}</td></tr>` + T.sub.map((x, k) => {
      const w = ts.map(t => t && t.subtareas ? t.subtareas[k].ms : null), hay = w.filter(y => y !== null);
      return `<tr><td style="padding-left:18px">${esc(x.n)} ${esc(x.txt)}</td><td></td>${w.map(y => `<td class="num">${seg1(y)}</td>`).join('')}<td class="num">${hay.length ? seg1(prom(hay)) : '—'}</td><td></td><td></td></tr>`;
    }).join('');
  }).join('');
  const caminos = datos.map(({T, ts}) => {
    const c = ts.filter(Boolean).map(t => t.metricas.camino);
    return `<tr><td>${esc(T.titulo)}</td><td>${T.esperado.camino.map((a, k) => `<span class="rz-chip">${esc(NOMBRE_AOI[a])}: ${c.filter(x => x.pasos[k] && x.pasos[k].estado !== 'no').length} de ${c.length}</span>`).join(' → ')}</td><td class="num">${c.filter(x => x.bien === x.pasos.length).length} de ${c.length}</td><td><button class="rz-sec" style="padding:3px 9px" data-grupo="${T.id}" data-s="${l[0].id}">Ver</button></td></tr>`;
  }).join('');
  return `<section class="rz-tarea"><b>Grupo · ${l.length} participantes</b>
    <table class="rz-tabla"><thead><tr><th>Tiempo</th><th>Esperado</th>${l.map(s => `<th>${esc(s.participante)}</th>`).join('')}<th>Promedio</th><th>A tiempo</th><th>Facilidad (1–7)</th></tr></thead><tbody>${tiempos}</tbody></table>
    <table class="rz-tabla"><thead><tr><th>Camino</th><th>Cuántos miraron cada área</th><th>En el orden esperado</th><th>Mapa del grupo</th></tr></thead><tbody>${caminos}</tbody></table></section>`;
}

// ---------- Mapas ----------
// Junta las fijaciones de una o varias sesiones por pantalla. Cada persona pesa lo mismo: se usa la parte de su
// tiempo que dedicó a cada punto, para que quien más demoró no tape a los demás.
function reunir(lista, idTarea, filtro){
  const grupos = new Map(), fx = [];
  lista.forEach(s => {
    const t = s.tareas.find(x => x && x.id === idTarea);
    if(!t || !t.fijaciones) return;
    const enApp = t.fijaciones.filter(f => f.aoi !== 'consigna');
    const total = enApp.reduce((a, f) => a + f.d, 0) || 1;
    enApp.forEach((f, i) => {
      const p = t.pantallas[f.v];
      if(!p || (filtro && !filtro(f))) return;
      const g = grupos.get(p.clave) || {clave: p.clave, nombre: p.nombre, ms: 0, img: `img|${s.id}|${t.id}|${f.v}`};
      g.ms += f.d; grupos.set(p.clave, g);
      fx.push({...f, n: i + 1, clave: p.clave, x: f.x / s.pantalla.w, y: f.y / s.pantalla.h, peso: f.d / total});
    });
  });
  return {fx, pantallas: [...grupos.values()].sort((a, b) => b.ms - a.ms)};
}
// Devuelve un lienzo con la pantalla y, encima, el mapa de calor o el recorrido numerado.
async function componer(tipo, datos, clave){
  const fondo = clave ? datos.pantallas.find(p => p.clave === clave) : datos.pantallas[0];
  const fx = clave ? datos.fx.filter(f => f.clave === clave) : datos.fx;
  const blob = fondo && await leer(fondo.img);
  const img = blob ? await createImageBitmap(blob) : null;
  const cv = document.createElement('canvas');
  const w = img ? img.width : innerWidth, h = img ? img.height : innerHeight, e = w / 1536, pie = Math.round(34 * e);
  cv.width = w; cv.height = h + pie;                    // el pie lleva la clave de colores, sin tapar la pantalla
  const c = cv.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, h, w, pie);
  const texto = (t, x) => { c.fillStyle = '#15233a'; c.font = `600 ${13 * e}px system-ui`; c.textAlign = 'start'; c.textBaseline = 'middle'; c.fillText(t, x, h + pie / 2); return x + c.measureText(t).width; };
  if(img) c.drawImage(img, 0, 0); else { c.fillStyle = '#e8edf3'; c.fillRect(0, 0, w, h); }
  const pts = fx.map(f => ({...f, x: f.x * w, y: f.y * h}));
  if(tipo === 'calor' && pts.length){
    await cargarBibliotecas();
    const r = 62 * e, capa = document.createElement('canvas');
    capa.width = w; capa.height = h;
    // El rojo es el punto donde se juntó más tiempo de mirada.
    const tope = Math.max(...pts.map(a => pts.reduce((s, b) => s + (Math.hypot(a.x - b.x, a.y - b.y) < r * .6 ? b.peso : 0), 0)));
    new SimpleHeat(capa).radius(r * .55, r * .6).data(pts.map(f => [f.x, f.y, f.peso]))
      .max(tope * .62).draw(.12);             // el difuminado baja el centro: se compensa para que el máximo llegue al rojo
    c.globalAlpha = .85; c.drawImage(capa, 0, 0); c.globalAlpha = 1;
    const x = texto('Menos tiempo', 14 * e) + 10 * e, g = c.createLinearGradient(x, 0, x + 160 * e, 0);
    [[0, 'blue'], [.33, 'cyan'], [.5, 'lime'], [.67, 'yellow'], [1, 'red']].forEach(([p, col]) => g.addColorStop(p, col));
    c.fillStyle = g; c.fillRect(x, h + pie / 2 - 7 * e, 160 * e, 14 * e);
    texto('Más tiempo mirando', x + 170 * e);
  } else if(pts.length){
    c.fillStyle = 'rgba(15,25,45,.22)'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#1d4ed8'; c.lineWidth = 2 * e; c.globalAlpha = .75;
    c.beginPath(); pts.forEach((f, i) => i ? c.lineTo(f.x, f.y) : c.moveTo(f.x, f.y)); c.stroke(); c.globalAlpha = 1;
    pts.forEach((f, i) => {
      const r = Math.max(11, Math.min(34, Math.sqrt(f.d) * .9)) * e;
      c.fillStyle = i === 0 ? 'rgba(21,128,61,.9)' : i === pts.length - 1 ? 'rgba(185,28,28,.9)' : 'rgba(29,78,216,.78)';
      c.beginPath(); c.arc(f.x, f.y, r, 0, 7); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 1.5 * e; c.stroke();
      c.fillStyle = '#fff'; c.font = `700 ${12 * e}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(String(f.n), f.x, f.y);
    });
    let x = 14 * e;
    [['rgba(21,128,61,.9)', 'Primera mirada'], ['rgba(185,28,28,.9)', 'Última'], ['rgba(29,78,216,.78)', 'Orden en que miró; más grande = más tiempo']].forEach(([col, t]) => {
      c.fillStyle = col; c.beginPath(); c.arc(x + 7 * e, h + pie / 2, 7 * e, 0, 7); c.fill();
      x = texto(t, x + 20 * e) + 22 * e;
    });
  }
  return {cv, n: pts.length, sinFondo: !img};
}
// Visor: M = {tipo, sesion, ids (sesiones), tarea, titulo, tramo, clave}
async function verMapa(M){
  R.mapa = M;
  const l = sesiones().filter(s => M.ids.includes(s.id)), t = l[0].tareas.find(x => x && x.id === M.tarea);
  const r = M.tramo === undefined ? null : tramos(t)[M.tramo];
  const datos = reunir(l, M.tarea, r && (f => f.t < r.fin && f.t + f.d > r.ini));
  const {cv, n, sinFondo} = await componer(M.tipo, datos, M.clave);
  pintar(`<div class="rz-capa rz-visor"><div class="rz-visor-barra"><b>${esc(M.titulo)}${r ? ` · ${r.ini / 1000}–${Math.round(r.fin / 1000)} s` : ''}</b>
    ${M.ids.length > 1 ? '' : `<span class="rz-fila"><button class="rz-sec" data-mapa="calor" aria-pressed="${M.tipo === 'calor'}">Mapa de calor</button><button class="rz-sec" data-mapa="recorrido" aria-pressed="${M.tipo === 'recorrido'}">Recorrido</button></span>`}
    <select class="rz-campo" id="rz-pantalla" aria-label="Pantalla" style="width:auto;max-width:380px"><option value="">Toda la tarea (sobre la pantalla más vista)</option>${datos.pantallas.map(p => `<option value="${esc(p.clave)}" ${p.clave === M.clave ? 'selected' : ''}>${esc(p.nombre)} (${(p.ms / 1000).toFixed(1)} s)</option>`).join('')}</select>
    <span class="rz-sub">${n ? n + ' fijaciones' : 'No hay fijaciones'}${sinFondo ? ' · sin imagen de la pantalla' : ''}</span>
    <button class="rz-prim" data-rz="bajar-mapa">Descargar PNG</button><button class="rz-sec" data-rz="volver-res" data-s="${M.sesion}">Cerrar</button></div><div class="rz-visor-img"></div></div>`);
  UI.querySelector('.rz-visor-img').appendChild(cv);
  R.lienzo = cv;
  $('rz-pantalla').addEventListener('change', e => verMapa({...M, clave: e.target.value || undefined}));
}
const nombreArchivo = M => [M.ids.length > 1 ? 'grupo' : sesiones().find(s => s.id === M.ids[0]).participante, M.tarea.replace('t', 'tarea'), M.tipo, M.tramo === undefined ? '' : 'tramo' + (M.tramo + 1), M.clave ? 'pantalla' : ''].filter(Boolean).join('_').replace(/[^\w-]+/g, '-') + '.png';
const aPNG = cv => new Promise(ok => cv.toBlob(ok, 'image/png'));
async function bajarTodos(){
  const l = sesiones(), lista = [];
  for(const modo of new Set(l.map(s => s.modo))){
    const g = l.filter(s => s.modo === modo);
    for(const T of TAREAS){
      g.forEach(s => ['calor', 'recorrido'].forEach(tipo => lista.push({tipo, ids: [s.id], tarea: T.id})));
      if(g.length > 1) lista.push({tipo: 'calor', ids: g.map(s => s.id), tarea: T.id});
    }
  }
  let k = 0;
  for(const M of lista){
    aviso(`Preparando ${++k} de ${lista.length}…`);
    const datos = reunir(l.filter(s => M.ids.includes(s.id)), M.tarea);
    if(!datos.fx.length) continue;
    descargar(nombreArchivo(M), await aPNG((await componer(M.tipo, datos)).cv));
    await new Promise(ok => setTimeout(ok, 250));
  }
  aviso('Listo. Si el navegador pregunta, permite descargar varios archivos.');
}

function descargar(nombre, texto, tipo){
  const a = document.createElement('a');
  a.href = URL.createObjectURL(texto instanceof Blob ? texto : new Blob(['\ufeff' + texto], {type: tipo}));
  a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function csv(){
  const cab = ['participante','modo','fecha','precision_px','tarea','aoi','objetivo','ttff_ms','fijaciones_antes','fijaciones','permanencia_ms','visitas','duracion_tarea_ms','facilidad_seq'];
  const filas = [cab.join(',')];
  sesiones().forEach(s => s.tareas.filter(t => t && t.metricas).forEach(t => {
    const ids = new Set([...Object.keys(t.metricas.porAOI), ...t.esperado.camino]);
    ids.forEach(a => {
      const x = t.metricas.porAOI[a];
      filas.push([s.participante, s.modo, s.fecha, s.precision ?? '', t.id, a, t.esperado.camino.includes(a) ? 1 : 0, x ? x.ttff : '', x ? x.antes : '', x ? x.n : 0, x ? x.permanencia : 0, x ? x.visitas : 0, t.metricas.duracion, t.seq ?? '']
        .map(v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v).join(','));
    });
  }));
  return filas.join('\n');
}

function csvTramos(){
  const filas = ['participante,modo,tarea,tramo_inicio_s,tramo_fin_s,area,permanencia_ms,clics'];
  const celda = v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v;
  sesiones().forEach(s => s.tareas.filter(t => t && t.metricas).forEach(t => tramos(t).forEach(r => {
    const perm = Object.fromEntries(r.areas);
    new Set([...Object.keys(perm), ...r.clics.map(c => c[3])]).forEach(a => filas.push([s.participante, s.modo, t.id, r.ini / 1000, (r.fin / 1000).toFixed(1), a, perm[a] || 0, r.clics.filter(c => c[3] === a).length].map(celda).join(',')));
  })));
  return filas.join('\n');
}

const celdaCSV = v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v;
function csvTiempos(){
  const filas = ['participante,modo,tarea,esperado_s,real_s,diferencia_s,camino_en_orden,camino_total,clics,facilidad_1_7,comentario,subtarea_1_s,subtarea_2_s,subtarea_3_s'];
  sesiones().forEach(s => s.tareas.filter(t => t && t.metricas).forEach(t => {
    const m = t.metricas, r = m.duracion / 1000;
    filas.push([s.participante, s.modo, t.titulo, t.esperado.segundos, r.toFixed(1), (r - t.esperado.segundos).toFixed(1), m.camino.bien, m.camino.pasos.length, m.clics, t.seq ?? '', t.comentario, ...[0, 1, 2].map(k => { const x = (t.subtareas || [])[k]; return x && x.ms !== null ? (x.ms / 1000).toFixed(1) : ''; })].map(celdaCSV).join(','));
  }));
  return filas.join('\n');
}
// Copia completa: métricas, muestras de la mirada e imágenes de las pantallas.
async function copiaTotal(){
  const extra = {}, url = b => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
  for(const k of await claves('')){ const v = await leer(k); extra[k] = v instanceof Blob ? await url(v) : v; }
  return JSON.stringify({sesiones: sesiones(), extra});
}

// ---------- Eventos ----------
// Nombre de lo que se pulsó, para contar la tarea como una lista de acciones.
const aoiDe = el => (AOIS.find(a => a.sel.some(q => el.closest(q))) || {id: 'otro'}).id;
function queEs(el){
  const sq = el.closest('[data-sq]');
  if(sq) return 'casilla ' + sq.dataset.sq;
  const b = el.closest('button, a, label, select, textarea, [data-acc]');
  if(!b) return nombreArea(aoiDe(el));
  const t = (b.id === 'pregunta' ? 'caja de preguntas' : b.innerText || b.getAttribute('aria-label') || b.title || '').replace(/[\uFE0E\uFE0F]/g, '').replace(/\s+/g, ' ').trim();
  return '«' + (t.length > 40 ? t.slice(0, 39) + '…' : t || nombreArea(aoiDe(b))) + '»';
}
document.addEventListener('click', e => {
  if(R.grabando && !e.target.closest('#rastreo-ui')){
    const t = R.sesion.tareas[R.tarea];
    t.clics.push([Math.round(performance.now() - R.inicio), e.clientX, e.clientY, aoiEn(e.clientX, e.clientY), queEs(e.target)]);
    if(e.target.closest('.cj, [data-acc="mover"]') && ['comparar', 'mejor'].includes(IAJ.app.paso().paso)) R.tarjeta = true;
    // Importar otra partida cambiaría la prueba: se anota el clic, pero no se abre.
    if(e.target.closest('[data-importar]')) e.stopImmediatePropagation();
  }
}, true);
UI.addEventListener('click', async e => {
  const cal = e.target.closest('[data-cal]');
  if(cal){ aprenderPunto(cal); return; }
  const seq = e.target.closest('[data-seq]');
  if(seq){
    UI.querySelectorAll('[data-seq]').forEach(b => b.setAttribute('aria-pressed', String(b === seq)));
    R.seqElegida = +seq.dataset.seq;
    UI.querySelector('[data-rz="seq"]').disabled = false;
    return;
  }
  const ver = e.target.closest('[data-ver]');
  if(ver){
    const ses = sesiones().find(x => x.id === ver.dataset.s), t = ses.tareas.filter(Boolean)[+ver.dataset.t];
    verMapa({tipo: ver.dataset.ver, sesion: ses.id, ids: [ses.id], tarea: t.id, titulo: ses.participante + ' · ' + t.titulo, tramo: ver.dataset.tramo === undefined ? undefined : +ver.dataset.tramo});
    return;
  }
  const gr = e.target.closest('[data-grupo]');
  if(gr){
    const l = sesiones(), modo = l.find(x => x.id === gr.dataset.s).modo, g = l.filter(x => x.modo === modo);
    verMapa({tipo: 'calor', sesion: gr.dataset.s, ids: g.map(x => x.id), tarea: gr.dataset.grupo, titulo: `Grupo (${g.length}) · ${TAREAS.find(T => T.id === gr.dataset.grupo).titulo}`});
    return;
  }
  const mp = e.target.closest('[data-mapa]');
  if(mp){ verMapa({...R.mapa, tipo: mp.dataset.mapa}); return; }
  const b = e.target.closest('[data-rz]');
  if(!b || b.disabled) return;
  switch(b.dataset.rz){
    case 'cargar-partida': cargarPartidaPropia(b); break;
    case 'empezar':
      R.participante = ($('rz-part').value || '').trim() || 'P';
      R.clip = !!($('rz-clip') && $('rz-clip').checked);
      b.disabled = true; aviso(MODO === 'camara' ? 'Pidiendo permiso para la cámara…' : '');
      try{ await cargarBibliotecas(); await iniciarCaptura(); }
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
    case 'prueba-off': colocarVideo(false); if(window.webgazer){ try{ webgazer.end(); }catch(e){} } R.fase = 'fin-prueba'; pintar(`<div class="rz-barra" style="padding:6px 8px 6px 14px"><span style="font-size:12px">Cámara apagada</span><button class="rz-prim" data-rz="nueva">Volver a probar</button></div>`); break;
    case 'diagnostico': descargar('diagnostico-mirada.json', JSON.stringify(R.diagnostico), 'application/json'); break;
    case 'recalibrar': verVideo(true); pantallaCalibracion(); break;
    case 'tareas': crearSesion(); R.tarea = -1; siguienteTarea(); break;
    case 'iniciar': iniciarTarea(); break;
    case 'termine': detenerTarea(); break;
    case 'seq': {
      const t = R.sesion.tareas[R.tarea];
      t.seq = R.seqElegida; t.comentario = ($('rz-com').value || '').trim(); R.seqElegida = null;
      guardarSesion(R.sesion); siguienteTarea(); break;
    }
    case 'resultados': abrirResultados(); break;
    case 'volver-res': pantallaResultados(b.dataset.s); break;
    case 'cerrar': case 'salir': pintar(`<div class="rz-barra" style="padding:6px 8px 6px 14px"><span style="font-size:12px">Rastreo ocular</span><button class="rz-prim" data-rz="abrir">Abrir</button></div>`); break;
    case 'abrir': R.fase === 'fin' || sesiones().length ? abrirResultados() : pantallaInicio(); break;
    case 'nueva': location.reload(); break;
    case 'json': descargar('iajedrez-rastreo.json', new Blob([await copiaTotal()], {type: 'application/json'})); break;
    case 'csv-tiempos': descargar('iajedrez-tiempos.csv', csvTiempos(), 'text/csv'); break;
    case 'imagenes': b.disabled = true; try{ await bajarTodos(); }finally{ b.disabled = false; } break;
    case 'bajar-mapa': descargar(nombreArchivo(R.mapa), await aPNG(R.lienzo)); break;
    case 'borrar-una': if(confirm('¿Borrar esta sesión? No se puede deshacer.')){
      localStorage.setItem(CLAVE, JSON.stringify(sesiones().filter(x => x.id !== b.dataset.s)));
      for(const pref of ['html', 'img', 'muestras', 'clip']) await borrarDe(`${pref}|${b.dataset.s}|`);
      if(sesiones().length) pantallaResultados(); else pantallaInicio();
    } break;
    case 'clip': { const x = sesiones().find(x => x.id === b.dataset.s), c = await leer(`clip|${b.dataset.s}|`); if(x && c) descargar(`${x.participante}-clip.${x.clip}`, c); else aviso('No se encontró el clip.'); } break;
    case 'csv': descargar('iajedrez-rastreo-metricas.csv', csv(), 'text/csv'); break;
    case 'csv-tramos': descargar('iajedrez-rastreo-tramos.csv', csvTramos(), 'text/csv'); break;
    case 'borrar': if(confirm('¿Borrar todas las sesiones de rastreo guardadas en este navegador?')){ localStorage.removeItem(CLAVE); await borrarDe(''); pantallaInicio(); } break;
  }
});
window.IAJ = window.IAJ || {};
window.IAJ.rastreo = {fijaciones, metricas, tramos, aoiEn, camino, subtareas, sesiones, csv, csvTramos, csvTiempos, reunir, componer, AOIS, TAREAS};
if(PRUEBA) pantallaPruebaInicio(); else pantallaInicio();
})();
