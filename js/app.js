'use strict';
// IAjedrez · interfaz principal.
// Sigue el análisis jerárquico de tareas del jugador que revisa su partida terminada:
//   Tarea 1 · Revisar si una jugada fue un error  → paso «¿Qué pasó?»
//   Tarea 2 · Comparar con otra jugada            → pasos «¿Qué debí jugar?» y «Comparar»
//   Tarea 3 · Comprobar una idea en el tablero    → mover piezas o escribir jugadas; «Cómo sigue»
// Bases de diseño (papers en papers/):
//   DirectGPT (Masson et al., CHI'24): el tablero es el objeto de trabajo; se señala y se mueve en vez de escribir
//     notación; todo es reversible («Volver a la partida», deshacer).
//   Gulf of Envisioning (Subramonyam et al., CHI'24): preguntas sugeridas (qué se puede pedir), «Entendí: …»
//     antes de responder (qué entendió el sistema) y evaluación en palabras (qué esperar de la respuesta).
//   Interactive Reasoning (Pang et al., IUI'26): «¿Cómo lo sabe IAjedrez?» muestra los pasos del cálculo y el
//     jugador declara su objetivo, que cambia la comparación.
//   Beyond Code Generation (Zamfirescu-Pereira et al., CHI'25): alternativas lado a lado contra el anclaje en
//     una sola respuesta, y poca información a la vez (un paso visible por vez).
//   DesignTrace (Peng et al., CHI'26): cada idea probada es una rama que se conserva y se puede revisar.
//   "What It Wants Me To Say" (Liu et al., CHI'23): reformular la pregunta en una frase predecible.
(function(){
const IAJ = window.IAJ, P = IAJ.partida, X = IAJ.explicar, C = IAJ.comparar, T = IAJ.tablero;
const J = P.jugadas, YO = P.color, RIVAL = YO === 'w' ? 'b' : 'w';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const INICIO = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const SIMBOLO = {'Imprecisión': '?!', 'Error': '?', 'Error grave': '??'};
const CLASE = {'Imprecisión': 'impre', 'Error': 'error', 'Error grave': 'grave'};
const PROPOSITOS = [{id: 'atacar', txt: 'Atacar'}, {id: 'defender', txt: 'Defender mis piezas'}, {id: 'mejorar', txt: 'Mejorar una pieza'}, {id: 'nada', txt: 'No lo sé'}];
const ESPERAS = [{id: 'material', txt: 'Ganar material'}, {id: 'jaque', txt: 'Dar jaque o mate'}, {id: 'doble', txt: 'Atacar dos piezas a la vez'}, {id: 'salvo', txt: 'Que mis piezas queden a salvo'}];
const PASOS = [{id: 'que', txt: '¿Qué pasó?'}, {id: 'mejor', txt: '¿Qué debí jugar?'}, {id: 'comparar', txt: 'Comparar'}, {id: 'sigue', txt: 'Cómo sigue'}];
const COLOR = c => c === 'w' ? 'blancas' : 'negras';

// ---------- Memoria de la revisión (se conserva al recargar) ----------
const CLAVE = 'iaj-revision-v1-' + P.id;
let g = {};
try{ g = JSON.parse(localStorage.getItem(CLAVE) || '{}') || {}; }catch(e){ g = {}; }
for(const k of ['revisados', 'revelado', 'proposito', 'hilos', 'intentos']) g[k] = g[k] || {};
const guardar = () => { try{ localStorage.setItem(CLAVE, JSON.stringify(g)); }catch(e){} };

const S = {
  sel: -1, paso: 'que', vista: null, pick: null,
  filas: [], evals: [], listo: false, progreso: 0, estado: 'Preparando Stockfish…',
  verRival: false, comp: 'tuya', flechasQue: {amenaza: true, real: true}, tocado: false, cand: {},
  msgExp: '', ultimoScroll: null, menu: null
};

// Evaluaciones de posiciones que el jugador explora (se piden al motor una vez por posición).
const EVS = new Map();
function pedirEval(fen){
  if(EVS.has(fen)) return;
  EVS.set(fen, null);
  C.evaluarPosicion(fen).then(r => { EVS.set(fen, r); render(); }).catch(() => EVS.delete(fen));
}

// ---------- Datos ----------
const fila = i => S.filas.find(f => f.index === i) || null;
const listaErrores = () => S.filas.filter(f => f.propio || S.verRival);
const misErrores = () => S.filas.filter(f => f.propio);
const turnoDe = fen => fen.split(' ')[1];
const uciJ = j => j.from + j.to + (j.san.includes('=') ? j.san.split('=')[1][0].toLowerCase() : '');
const verd = ev => X.veredicto(ev, YO);
const chip = v => `<span class="ev ev-${v.cls}" title="Evaluación de Stockfish: ${esc(v.num)} (desde tu lado)">${esc(v.txt)}</span>`;
const etq = (fen, uci) => C.prefijo(fen) + (P.uciAEspanol(fen, uci) || uci);
function datos(i){
  const j = J[i], antes = S.evals[i] || null, despues = S.evals[i + 1] || null;
  const mejorUci = antes && antes.mejor ? antes.mejor : null;
  return {j, f: fila(i), antes, despues, mejorUci, esMejor: !!mejorUci && mejorUci.slice(0, 4) === j.from + j.to, propio: j.color === YO};
}
function movDe(fen, uci, autor){
  const r = C.jugar(fen, uci);
  if(!r) return null;
  const san = P.enEspanol(r.m.san);
  return {from: r.m.from, to: r.m.to, color: r.m.color, san, etiqueta: C.prefijo(fen) + san, fen: r.fen, fenAntes: fen, uci, autor, captura: r.m.captured || ''};
}
function vistaLinea(tipo, titulo, fen0, pv, max, paso){
  const l = X.seguir(fen0, pv, max);
  return {tipo, titulo, fen0, jugadas: l.jugadas.map(m => ({...m, uci: m.from + m.to, autor: 'motor'})), paso: Math.min(paso, l.jugadas.length), editable: false};
}
const fenActual = () => S.vista ? (S.vista.paso ? S.vista.jugadas[S.vista.paso - 1].fen : S.vista.fen0) : (S.sel < 0 ? INICIO : J[S.sel].fenDespues);
const nombreYo = YO === 'w' ? P.blancas : P.negras, nombreRival = YO === 'w' ? P.negras : P.blancas;

// ---------- Leer jugadas escritas (español o inglés) ----------
const ES = {R: 'K', D: 'Q', T: 'R', A: 'B', C: 'N'};
const RE_SAN = /^([RDTACKQBN]?[a-h]?[1-8]?x?[a-h][1-8](=?[RDTACQBN])?|[O0]-[O0](-[O0])?)[+#]?$/;
function tokens(texto){
  return String(texto).replace(/[¿?¡!,;()"«»]/g, ' ').split(/\s+/)
    .map(t => t.replace(/^\d+\s*(\.{1,3}|…)/, '').replace(/[.…]+$/, '').replace(/^x(?=[a-h])/, ''))
    .filter(t => RE_SAN.test(t));
}
const aIngles = t => t.replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O').replace(/^[RDTAC](?=[a-h1-8x])/, c => ES[c]).replace(/=([DTAC])/, (_, c) => '=' + ES[c]);
function leerJugadas(texto, fen){
  const t = new Chess(fen), ok = [];
  let fallo = null;
  for(const tok of tokens(texto)){
    let m = t.move(aIngles(tok), {sloppy: true});
    if(!m && /^[KQRBN]/.test(tok)) m = t.move(tok, {sloppy: true});
    if(!m){ fallo = tok; break; }
    ok.push(m.from + m.to + (m.promotion || ''));
  }
  return {ok, fallo, n: tokens(texto).length};
}

// ---------- Vistas del tablero ----------
// Sin vista: la partida. Con vista: una línea aparte (no cambia la partida) que se recorre con ‹ ›.
//   linea (lo que espera el motor) · mejor (la mejor jugada) · comparar (una alternativa y su respuesta)
//   intento (el jugador busca la mejor jugada) · explorar (ideas propias, editable)
function prepararPaso(){
  S.pick = null; S.msgExp = '';
  if(S.sel < 0){ S.vista = null; return; }
  const d = datos(S.sel);
  if(S.paso === 'que') S.vista = null;
  else if(S.paso === 'mejor'){
    if(g.revelado[S.sel] || d.esMejor){
      S.vista = d.antes && d.antes.pv && d.antes.pv.length ? vistaLinea('mejor', 'La mejor jugada y cómo sigue', d.j.fenAntes, d.antes.pv, 6, 1) : null;
    } else {
      S.vista = {tipo: 'intento', titulo: 'Tu turno: busca algo mejor que ' + d.j.etiqueta, fen0: d.j.fenAntes, jugadas: [], paso: 0, editable: true};
    }
  }
  else if(S.paso === 'comparar'){ cargarCandidatas(S.sel); mostrarComparacion(S.comp); }
  else if(S.paso === 'sigue'){
    const pv = d.despues ? d.despues.pv : [];
    S.vista = pv && pv.length ? vistaLinea('linea', 'Cómo seguiría según Stockfish', d.j.fenDespues, pv, 8, 1) : null;
  }
}
function cargarCandidatas(i){
  if(S.cand[i] || i < 0) return;
  S.cand[i] = 'cargando';
  C.cargar(i).then(l => { S.cand[i] = l; l.forEach(c => sembrar(c.fen, c.ev, (c.pv || []).slice(1))); render(); }).catch(() => { S.cand[i] = 'error'; render(); });
}
function opcionesComparar(i){
  const d = datos(i), out = [];
  out.push({key: 'tuya', tag: d.propio ? 'Tu jugada' : 'Jugada del rival', uci: uciJ(d.j), ev: d.despues, respuestaUci: d.despues && d.despues.pv ? d.despues.pv[0] : null, autor: 'partida'});
  const cand = S.cand[i];
  if(Array.isArray(cand)) cand.forEach((c, k) => out.push({key: 'c' + k, tag: k === 0 && !d.esMejor ? 'Mejor según Stockfish' : 'Alternativa', uci: c.uci, ev: c.ev, respuestaUci: c.pv && c.pv[1], autor: 'motor', mejor: k === 0 && !d.esMejor}));
  (g.intentos[i] || []).forEach(u => {
    if(out.some(o => o.uci.slice(0, 4) === u.slice(0, 4))){ const o = out.find(o => o.uci.slice(0, 4) === u.slice(0, 4)); o.tuIdea = true; return; }
    const m = movDe(d.j.fenAntes, u);
    if(!m) return;
    pedirEval(m.fen);
    const ev = EVS.get(m.fen);
    out.push({key: 'i' + u, tag: 'Tu idea', uci: u, ev, respuestaUci: ev && ev.mejor, autor: 'tu', pendiente: !ev});
  });
  return out;
}
function mostrarComparacion(key){
  const d = datos(S.sel), ops = opcionesComparar(S.sel);
  const o = ops.find(x => x.key === key) || ops[0];
  S.comp = o.key;
  const m = movDe(d.j.fenAntes, o.uci, o.autor);
  if(!m){ S.vista = null; return; }
  const jug = [m];
  if(o.respuestaUci){ const r = movDe(m.fen, o.respuestaUci, 'motor'); if(r) jug.push(r); }
  const titulo = o.key === 'tuya' ? (d.propio ? 'Tu jugada ' : 'La jugada ') + m.etiqueta + ' y la respuesta del rival' : o.tag + ': ' + m.etiqueta + ' en lugar de ' + d.j.etiqueta;
  S.vista = {tipo: 'comparar', titulo, fen0: d.j.fenAntes, jugadas: jug, paso: 1, editable: false, clave: o.key};
}
// Muestra en «Comparar» la opción de una jugada concreta (puede coincidir con una candidata del motor).
function compararUci(uci){
  const o = opcionesComparar(S.sel).find(x => x.uci.slice(0, 4) === uci.slice(0, 4));
  mostrarComparacion(o ? o.key : 'i' + uci);
}
function tipoFlecha(v, m){
  if(m.autor === 'partida') return 'jugada';
  if(m.color === YO){
    if(m.autor === 'tu') return 'tuya';
    return v.tipo === 'linea' ? 'jugada' : 'mejor';
  }
  return v.tipo === 'linea' ? 'amenaza' : 'respuesta';
}
function flechas(){
  const out = [];
  if(S.vista){
    const v = S.vista, k = v.paso;
    if(k > 0){ const m = v.jugadas[k - 1]; out.push({from: m.from, to: m.to, tipo: tipoFlecha(v, m)}); }
    if(v.tipo === 'comparar' && k === 1 && v.jugadas[1]) out.push({from: v.jugadas[1].from, to: v.jugadas[1].to, tipo: 'respuesta', tenue: true, fina: true});
    if(v.editable && k === v.jugadas.length && k > 0){
      const e = EVS.get(fenActual());
      if(e && e.mejor) out.push({from: e.mejor.slice(0, 2), to: e.mejor.slice(2, 4), tipo: turnoDe(fenActual()) === YO ? 'mejor' : 'respuesta', tenue: true, fina: true});
    }
    return out;
  }
  if(S.sel < 0) return out;
  const j = J[S.sel];
  out.push({from: j.from, to: j.to, tipo: 'jugada'});
  const f = fila(S.sel);
  if(f && S.paso === 'que'){
    const ex = X.error(f);
    if(ex && ex.respuesta && S.flechasQue.amenaza) out.push({from: ex.respuesta.from, to: ex.respuesta.to, tipo: 'amenaza'});
    if(ex && ex.real && !ex.rivalAcerto && S.flechasQue.real) out.push({from: ex.real.from, to: ex.real.to, tipo: 'real'});
  }
  return out;
}
const interactivo = () => {
  const t = new Chess(fenActual());
  if(t.game_over()) return false;
  if(S.vista && S.vista.tipo === 'intento' && S.vista.paso > 0) return false;
  return true;
};

// ---------- Acciones ----------
function seleccionar(i){
  S.sel = Math.max(-1, Math.min(J.length - 1, i));
  S.paso = 'que'; S.comp = 'tuya'; S.vista = null; S.pick = null; S.tocado = true; S.msgExp = ''; S.menu = null;
  render();
}
function irPaso(p){
  if(S.sel < 0) return;
  S.paso = p;
  if(p === 'comparar' && fila(S.sel)){ g.revisados[S.sel] = true; guardar(); }
  prepararPaso();
  render();
}
function salirVista(){ S.vista = null; S.pick = null; S.msgExp = ''; if(S.paso !== 'que') S.paso = 'que'; render(); }
function mover(d){
  if(S.vista){
    const v = S.vista;
    v.paso = Math.max(0, Math.min(v.jugadas.length, v.paso + d));
    S.pick = null; render();
  } else {
    const n = Math.max(-1, Math.min(J.length - 1, S.sel + d));
    if(n !== S.sel){ const p = S.paso; seleccionar(n); if(p !== 'que' && n >= 0){ S.paso = p; prepararPaso(); render(); } }
  }
}
function errorRelativo(d){
  const l = listaErrores();
  if(!l.length) return;
  if(S.sel >= 0 && fila(S.sel) && d > 0){ g.revisados[S.sel] = true; guardar(); }
  const pos = l.findIndex(f => f.index === S.sel);
  let k;
  if(pos < 0) k = d > 0 ? l.findIndex(f => f.index > S.sel) : l.map(f => f.index < S.sel).lastIndexOf(true);
  else k = pos + d;
  if(k < 0 || k >= l.length) return;
  seleccionar(l[k].index);
}
// El jugador mueve una pieza en el tablero.
function jugarUsuario(uci){
  const fen = fenActual(), mov = movDe(fen, uci, 'tu');
  if(!mov) return;
  const v = S.vista;
  S.pick = null; S.msgExp = '';
  if(v && v.tipo === 'intento' && v.paso === 0){
    v.jugadas = [mov]; v.paso = 1;
    registrarIdea(S.sel, mov.uci);
  } else if(v && v.tipo === 'comparar' && v.paso === 0){
    registrarIdea(S.sel, mov.uci);
    compararUci(mov.uci);
  } else if(v && v.editable){
    v.jugadas = v.jugadas.slice(0, v.paso).concat(mov); v.paso++;
  } else {
    // Una rama nueva: la partida (o la línea que se veía) queda intacta.
    const desde = v ? (v.paso ? v.jugadas[v.paso - 1].etiqueta : 'la posición inicial de la línea') : (S.sel < 0 ? 'el inicio' : J[S.sel].etiqueta);
    S.vista = {tipo: 'explorar', titulo: 'Probando una idea desde ' + desde, fen0: fen, jugadas: [mov], paso: 1, editable: true, esperado: null};
  }
  pedirEval(fenActual());
  render();
}
function registrarIdea(i, uci){
  if(i < 0) return;
  const l = g.intentos[i] = g.intentos[i] || [];
  if(!l.includes(uci)) l.push(uci);
  if(l.length > 6) l.shift();
  guardar();
}
function clicTablero(sq, teclado){
  if(!interactivo()) return;
  const t = new Chess(fenActual());
  if(S.pick){
    const mv = t.moves({square: S.pick, verbose: true}).find(m => m.to === sq);
    if(mv){ jugarUsuario(mv.from + mv.to + (mv.promotion ? 'q' : '')); if(teclado) tablero.enfocar(sq); return; }
  }
  const p = t.get(sq);
  S.pick = p && p.color === t.turn() && S.pick !== sq ? sq : null;
  dibujarTablero();
  if(teclado) tablero.enfocar(sq);
}
function reproducir(texto){
  const fenBase = fenActual();
  let r = leerJugadas(texto, fenBase), base = fenBase;
  // Si no encaja en la posición del tablero, se prueba desde antes de la jugada elegida.
  if(!r.ok.length && S.sel >= 0){ const r2 = leerJugadas(texto, J[S.sel].fenAntes); if(r2.ok.length){ r = r2; base = J[S.sel].fenAntes; } }
  if(!r.n){ S.msgExp = 'No reconocí jugadas. Escríbelas como Cf3, exd5, Dxb7+ u O-O (también en inglés: Nf3, Qxb7+).'; render(); return false; }
  if(!r.ok.length){ S.msgExp = `«${r.fallo}» no es una jugada legal en esta posición. Le toca a las ${COLOR(turnoDe(fenBase))}.`; render(); return false; }
  const movs = [];
  let fen = base;
  for(const u of r.ok){ const m = movDe(fen, u, 'tu'); movs.push(m); fen = m.fen; }
  const v = S.vista;
  if(v && v.editable && base === fenBase && v.tipo === 'explorar'){ v.jugadas = v.jugadas.slice(0, v.paso).concat(movs); v.paso = v.jugadas.length; }
  else S.vista = {tipo: 'explorar', titulo: 'Probando ' + movs.map(m => m.san).join(' '), fen0: base, jugadas: movs, paso: 1, editable: true, esperado: null};
  S.msgExp = r.fallo ? `Reproduje ${r.ok.length} jugada(s). «${r.fallo}» no es legal después de eso.` : '';
  movs.forEach(m => pedirEval(m.fen));
  render();
  return true;
}

// Comprueba lo que el jugador esperaba de su idea (Tarea 3.3).
function comprobar(id, v){
  const fen = fenActual(), t = new Chess(fen);
  const hechas = v.jugadas.slice(0, v.paso), mias = hechas.filter(m => m.color === YO), ult = mias[mias.length - 1];
  if(!hechas.length) return {ok: null, txt: 'Haz una jugada para comprobarlo.'};
  if(id === 'material'){
    const d = X.balance(fen, YO) - X.balance(v.fen0, YO);
    if(d > 0) return {ok: true, txt: `Sí: ganas material (${d} ${d === 1 ? 'punto' : 'puntos'}: peón 1, caballo/alfil 3, torre 5, dama 9).`};
    if(d < 0) return {ok: false, txt: `No: pierdes material (${-d} ${d === -1 ? 'punto' : 'puntos'}).`};
    return {ok: false, txt: 'Todavía no: el material sigue igual. Prueba a seguir la línea.'};
  }
  if(id === 'jaque'){
    const ultima = hechas[hechas.length - 1];
    if(ultima.color === YO && t.in_checkmate()) return {ok: true, txt: '¡Sí: es jaque mate!'};
    if(ultima.color === YO && t.in_check()) return {ok: true, txt: `Sí: ${ultima.etiqueta} da jaque.`};
    return {ok: false, txt: 'No: tu última jugada no da jaque.'};
  }
  if(id === 'doble'){
    if(!ult) return {ok: null, txt: 'Mueve una de tus piezas para comprobarlo.'};
    const a = X.ataques(ult.fen, ult.to).filter(x => x.tipo !== 'p');
    const jaque = new Chess(ult.fen).in_check();
    const n = a.filter(x => x.tipo !== 'k').length + (jaque ? 1 : 0);
    const que = a.filter(x => x.tipo !== 'k').map(x => X.el(x.tipo) + ' de ' + x.sq).concat(jaque ? ['al rey (jaque)'] : []);
    if(n >= 2) return {ok: true, txt: `Sí: después de ${ult.etiqueta} tu ${X.PIEZA[new Chess(ult.fen).get(ult.to).type]} ataca ${X.lista(que)} a la vez.`};
    return {ok: false, txt: que.length ? `No del todo: ${ult.etiqueta} ataca solo ${que[0]}.` : `No: ${ult.etiqueta} no ataca ninguna pieza importante.`};
  }
  if(id === 'salvo'){
    const p = X.enPeligro(fen, YO);
    if(!p.length) return {ok: true, txt: 'Sí: ninguna de tus piezas queda atacada sin defensa.'};
    return {ok: false, txt: `No: ${p.map(x => 'tu ' + X.PIEZA[x.tipo] + ' de ' + x.sq).join(', ')} queda${p.length > 1 ? 'n' : ''} en peligro (la ataca el ${X.PIEZA[p[0].por.tipo]} de ${p[0].por.sq}).`};
  }
  return {ok: null, txt: ''};
}

// ---------- Dibujo ----------
const tablero = T.crear($('tablero'), clicTablero);
function dibujarTablero(){
  const fen = fenActual(), t = new Chess(fen);
  let ultima = null;
  if(S.vista){ if(S.vista.paso) ultima = S.vista.jugadas[S.vista.paso - 1]; }
  else if(S.sel >= 0) ultima = J[S.sel];
  const fl = flechas();
  tablero.dibujar({
    fen, orient: YO, flechas: fl, ultima, sel: S.pick, interactivo: interactivo(),
    destinos: S.pick ? t.moves({square: S.pick, verbose: true}).map(m => m.to) : [],
    jaque: t.in_check() ? t.turn() : null, turno: t.turn()
  });
  $('leyenda').innerHTML = T.leyenda(fl.map(f => f.tipo));
  $('j-arriba').classList.toggle('turno', turnoDe(fen) === RIVAL);
  $('j-abajo').classList.toggle('turno', turnoDe(fen) === YO);
}

function htmlModo(){
  if(!S.vista){
    const donde = S.sel < 0 ? 'Posición inicial' : 'Después de ' + J[S.sel].etiqueta;
    return `<div class="modo modo-partida"><span class="modo-punto" aria-hidden="true"></span><span><b>Tu partida</b> · ${esc(donde)}</span><span class="modo-hint">Mueve una pieza para probar una idea</span></div>`;
  }
  const v = S.vista;
  const ic = {linea: '↪', mejor: '★', comparar: '⇄', intento: '?', explorar: '✎'}[v.tipo] || '↪';
  return `<div class="modo modo-vista modo-${v.tipo}"><span class="modo-ic" aria-hidden="true">${ic}</span><span class="modo-txt"><b>${esc(v.titulo)}</b><small>Línea aparte: tu partida no cambia</small></span><button type="button" class="btn-volver" data-acc="salir">← Volver a la partida <kbd>Esc</kbd></button></div>`;
}

function htmlNav(){
  if(S.vista){
    const v = S.vista, k = v.paso;
    return `<button type="button" class="nav-b" data-acc="mover" data-arg="-1" aria-label="Paso anterior" ${k ? '' : 'disabled'}>‹</button>
      <div class="nav-txt"><b>${k ? esc(v.jugadas[k - 1].etiqueta) : 'Antes de la línea'}</b><small>Paso ${k} de ${v.jugadas.length}</small></div>
      <button type="button" class="nav-b" data-acc="mover" data-arg="1" aria-label="Paso siguiente" ${k < v.jugadas.length ? '' : 'disabled'}>›</button>`;
  }
  return `<button type="button" class="nav-b chico" data-acc="ir" data-arg="-1" aria-label="Ir al inicio" ${S.sel < 0 ? 'disabled' : ''}>«</button>
    <button type="button" class="nav-b" data-acc="mover" data-arg="-1" aria-label="Jugada anterior" ${S.sel < 0 ? 'disabled' : ''}>‹</button>
    <div class="nav-txt"><b>${S.sel < 0 ? 'Inicio' : esc(J[S.sel].etiqueta)}</b><small>${S.sel < 0 ? 'Antes de la primera jugada' : 'Jugada ' + (S.sel + 1) + ' de ' + J.length}</small></div>
    <button type="button" class="nav-b" data-acc="mover" data-arg="1" aria-label="Jugada siguiente" ${S.sel >= J.length - 1 ? 'disabled' : ''}>›</button>
    <button type="button" class="nav-b chico" data-acc="ir" data-arg="${J.length - 1}" aria-label="Ir al final" ${S.sel >= J.length - 1 ? 'disabled' : ''}>»</button>`;
}

function lineaEval(fen, editable){
  const e = EVS.get(fen);
  if(!EVS.has(fen)) pedirEval(fen);
  if(!e) return `<span class="cargando"><span class="spin" aria-hidden="true"></span>Stockfish está evaluando esta posición…${S.listo ? '' : ' (primero termina de analizar tu partida)'}</span>`;
  if(e.fin === 'mate') return `${chip(verd(e))}`;
  if(e.fin === 'tablas') return `${chip(verd(e))} <span>No quedan jugadas: tablas.</span>`;
  const turno = turnoDe(fen), sug = e.mejor ? etq(fen, e.mejor) : '';
  const quien = turno === YO ? 'Tu mejor jugada aquí' : 'El rival respondería';
  return `<span>Posición: ${chip(verd(e))}</span>${sug ? `<span class="exp-sug">${quien}: <b>${esc(sug)}</b>${editable ? ` <button type="button" class="mini" data-acc="jugar-sug" data-arg="${e.mejor}">Jugarla</button>` : ''}</span>` : ''}`;
}

function htmlExplorar(){
  const v = S.vista;
  $('exp-etq').textContent = v && v.editable ? 'Agregar jugadas escritas' : '¿Tienes una idea? Mueve una pieza o escribe jugadas';
  const msg = S.msgExp ? `<p class="exp-msg" role="alert">${esc(S.msgExp)}</p>` : '';
  if(!v) return msg;
  const chips = `<div class="exp-pasos" aria-label="Jugadas de la línea"><button type="button" class="pchip ${v.paso === 0 ? 'on' : ''}" data-acc="linpaso" data-arg="0">Inicio</button>${v.jugadas.map((m, k) => `<button type="button" class="pchip ${m.color === YO ? 'yo' : 'riv'} ${v.paso === k + 1 ? 'on' : ''}" data-acc="linpaso" data-arg="${k + 1}" title="${m.color === YO ? 'Tu jugada' : 'Jugada del rival'}">${esc(m.etiqueta)}</button>`).join('')}</div>`;
  const ev = `<div class="exp-eval">${lineaEval(fenActual(), v.editable)}</div>`;
  const acc = v.editable && v.tipo !== 'intento' ? `<div class="exp-acc"><button type="button" class="mini" data-acc="deshacer" ${v.paso ? '' : 'disabled'}>↶ Deshacer</button><span class="exp-ayuda">Mueve cualquier pieza: le toca a las ${COLOR(turnoDe(fenActual()))}.</span></div>` : '';
  let espera = '';
  if(v.tipo === 'explorar'){
    const r = v.esperado ? comprobar(v.esperado, v) : null;
    espera = `<div class="exp-espera"><span class="exp-q">¿Qué esperas conseguir?</span><div class="seg">${ESPERAS.map(e => `<button type="button" class="segb" data-acc="esperar" data-arg="${e.id}" aria-pressed="${v.esperado === e.id}">${e.txt}</button>`).join('')}</div>
      ${r && r.txt ? `<p class="comp ${r.ok === true ? 'ok' : r.ok === false ? 'no' : ''}">${r.ok === true ? '✓ ' : r.ok === false ? '✗ ' : ''}${esc(r.txt)}</p>` : ''}</div>`;
  }
  return chips + ev + acc + espera + msg;
}

// Gráfico de la partida: probabilidad de ganar desde tu lado, con los errores marcados (resumen primero).
function htmlGrafica(){
  const n = J.length, ev = S.evals;
  if(!ev.length) return `<div class="graf vacia"><span class="spin" aria-hidden="true"></span> Se dibuja mientras Stockfish analiza…</div>`;
  const wp = e => { const p = Math.max(-1000, Math.min(1000, X.puntos(e, YO))); return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * p)) - 1); };
  const pts = ev.map((e, k) => [k / n * 100, 100 - wp(e)]);
  const linea = pts.map(p => p.map(x => x.toFixed(2)).join(',')).join(' ');
  const area = `0,50 ${linea} ${pts[pts.length - 1][0].toFixed(2)},50`;
  const marcas = listaErrores().filter(f => ev[f.index + 1]).map(f => {
    const [x, y] = pts[f.index + 1];
    return `<button type="button" class="gm ${CLASE[f.kind]} ${f.propio ? '' : 'rival'} ${S.sel === f.index ? 'on' : ''}" style="left:${x}%;top:${y}%" data-acc="ir" data-arg="${f.index}" aria-label="${esc(J[f.index].etiqueta)}: ${f.kind}${f.propio ? '' : ' del rival'}" title="${esc(J[f.index].etiqueta)} · ${f.kind}"></button>`;
  }).join('');
  const selX = S.sel >= 0 ? (S.sel + 1) / n * 100 : 0;
  return `<div class="graf" id="graf-area">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><clipPath id="gArriba"><rect x="0" y="0" width="100" height="50"/></clipPath><clipPath id="gAbajo"><rect x="0" y="50" width="100" height="50"/></clipPath></defs>
      <polygon points="${area}" class="g-bien" clip-path="url(#gArriba)"/><polygon points="${area}" class="g-mal" clip-path="url(#gAbajo)"/>
      <line x1="0" y1="50" x2="100" y2="50" class="g-medio"/>
      <polyline points="${linea}" class="g-linea"/>
      ${S.sel >= 0 ? `<line x1="${selX}" y1="0" x2="${selX}" y2="100" class="g-sel"/>` : ''}
    </svg>${marcas}
    <span class="g-et arriba">Vas ganando</span><span class="g-et abajo">Vas perdiendo</span>
  </div>`;
}

function htmlLista(){
  let h = '';
  for(let n = 0; n < J.length; n += 2){
    const celda = i => {
      const j = J[i];
      if(!j) return '<span></span>';
      const f = fila(i), ver = f && (f.propio || S.verRival);
      return `<button type="button" class="jug ${j.color === YO ? 'mia' : ''} ${S.sel === i ? 'on' : ''} ${ver ? 'm-' + CLASE[f.kind] : ''}" data-acc="ir" data-arg="${i}" ${S.sel === i ? 'aria-current="true"' : ''}>${esc(j.sanEs)}${ver ? `<span class="simj">${SIMBOLO[f.kind]}</span>` : ''}${ver && f.propio && g.revisados[i] ? '<span class="rev-ok" title="Revisado">✓</span>' : ''}</button>`;
    };
    h += `<div class="fila-j"><span class="num">${n / 2 + 1}</span>${celda(n)}${celda(n + 1)}</div>`;
  }
  return h;
}

function htmlErrores(){
  const mios = misErrores(), l = listaErrores();
  const rev = mios.filter(f => g.revisados[f.index]).length;
  const pct = mios.length ? Math.round(rev / mios.length * 100) : 0;
  let cabeza;
  if(!S.listo && !S.filas.length) cabeza = `<div class="err-cab"><h2>Tus errores</h2><span class="err-n"><span class="spin" aria-hidden="true"></span>${esc(S.estado)}</span></div><div class="barra"><i style="width:${Math.round(S.progreso * 100)}%"></i></div>`;
  else cabeza = `<div class="err-cab"><h2>Tus errores</h2><span class="err-n">${S.listo ? `Revisaste <b>${rev} de ${mios.length}</b>` : esc(S.estado)}</span></div><div class="barra ${S.listo ? 'ok' : ''}"><i style="width:${S.listo ? pct : Math.round(S.progreso * 100)}%"></i></div>`;
  if(S.listo && !mios.length) return cabeza + `<p class="err-vacio">✓ Stockfish no encontró errores tuyos en esta partida.</p>`;
  const chips = l.map(f => `<button type="button" class="echip ${CLASE[f.kind]} ${f.propio ? '' : 'rival'} ${S.sel === f.index ? 'on' : ''}" data-acc="ir" data-arg="${f.index}" aria-label="${esc(J[f.index].etiqueta)}, ${f.kind}${f.propio ? '' : ' del rival'}${g.revisados[f.index] ? ', revisado' : ''}">
      <span class="sim">${SIMBOLO[f.kind]}</span>${esc(J[f.index].etiqueta)}${f.propio && g.revisados[f.index] ? '<span class="ok" aria-hidden="true">✓</span>' : ''}</button>`).join('');
  return cabeza + `<div class="echips">${chips}</div>`;
}

// ---------- Panel de revisión ----------
function htmlBienvenida(){
  const mios = misErrores();
  const peor = mios.slice().sort((a, b) => X.puntos(b.antes, YO) - X.puntos(b.despues, YO) - (X.puntos(a.antes, YO) - X.puntos(a.despues, YO)))[0];
  return `<div class="bienv">
    <h3>¿Qué quieres revisar de esta partida?</h3>
    <p>Stockfish revisa cada jugada en tu navegador y IAjedrez te lo explica con palabras y flechas, sin que tengas que leer notación.</p>
    <ol class="tareas">
      <li><b>Ver si una jugada fue un error.</b> Elige un error de arriba o una jugada de la lista.</li>
      <li><b>Compararla con otra.</b> Dentro de cada error: «¿Qué debí jugar?» y «Comparar».</li>
      <li><b>Probar una idea.</b> Mueve cualquier pieza en el tablero o escribe jugadas debajo de él.</li>
    </ol>
    ${peor ? `<button type="button" class="btn-prim" data-acc="ir" data-arg="${peor.index}">Empezar por el error que más te costó: ${esc(J[peor.index].etiqueta)}</button>`
      : S.listo ? '' : '<p class="nota"><span class="spin" aria-hidden="true"></span> Mientras tanto puedes recorrer la partida con ‹ › o con las flechas del teclado.</p>'}
  </div>`;
}

function htmlMotivos(ms){
  if(!ms.length) return '';
  const ic = {mal: '⚠', bien: '✓', neutro: '•'};
  return `<ul class="motivos">${ms.map(m => `<li class="mo-${m.tipo}"><span class="mo-ic" aria-hidden="true">${ic[m.tipo]}</span>${esc(m.txt)}</li>`).join('')}</ul>`;
}

function htmlComoLoSabe(d, ex){
  const l = ex ? ex.linea : [];
  return `<details class="como"><summary>¿Cómo lo sabe IAjedrez?</summary><ol>
    <li>Stockfish evaluó la posición antes de ${esc(d.j.etiqueta)}: ${chip(verd(d.antes))} <span class="num">${esc(verd(d.antes).num)}</span></li>
    <li>Y después: ${chip(verd(d.despues))} <span class="num">${esc(verd(d.despues).num)}</span></li>
    ${l.length ? `<li>Siguió la línea que espera el motor: ${l.map(m => esc(m.etiqueta)).join(' ')}</li>` : ''}
    ${ex && (ex.pierdo.length || ex.gano.length) ? `<li>Contó el material al final de esa línea: ${ex.pierdo.length ? 'se pierde ' + esc(X.lista(ex.pierdo)) : ''}${ex.gano.length ? (ex.pierdo.length ? ' a cambio de ' : 'se gana ') + esc(X.lista(ex.gano)) : ''}.</li>` : ''}
    <li>Revisó qué piezas quedan atacadas en el tablero.</li>
  </ol><p class="fuente">Stockfish (profundidad 12) corre en tu navegador. Los números miden la ventaja en peones (+ es bueno para ti). Las frases se arman con estos cálculos: no hay un modelo de lenguaje.</p></details>`;
}

function pasoQue(d){
  const f = d.f;
  if(!d.despues) return `<p class="cargando"><span class="spin" aria-hidden="true"></span>Stockfish todavía no llega a esta jugada.</p>`;
  if(f){
    const ex = X.error(f);
    const real = X.enLaPartida(ex, f.propio);
    const ms = X.motivos(ex.conceptos, {propio: f.propio}).filter(m => m.tipo !== 'bien').slice(0, 2);
    return `<p class="lead">${esc(X.quePaso(ex, f.propio))}</p>
      ${htmlMotivos(ms)}
      <p class="real real-${real.tipo}">${esc(real.txt)}</p>
      <div class="toggles" aria-label="Flechas en el tablero">
        ${ex.respuesta ? `<button type="button" class="tog" data-acc="flecha" data-arg="amenaza" aria-pressed="${S.flechasQue.amenaza}">${T.leyenda(['amenaza'])}</button>` : ''}
        ${ex.real && !ex.rivalAcerto ? `<button type="button" class="tog" data-acc="flecha" data-arg="real" aria-pressed="${S.flechasQue.real}">${T.leyenda(['real'])}</button>` : ''}
      </div>
      <div class="acciones"><button type="button" class="btn-sec" data-acc="paso" data-arg="sigue">Ver la amenaza paso a paso</button><button type="button" class="btn-sec" data-acc="probar-aqui">No me convence: probarlo yo</button></div>
      ${htmlComoLoSabe(d, ex)}`;
  }
  const v = verd(d.despues);
  const ms = X.motivos(X.conceptos(d.j.fenAntes, uciJ(d.j)), {propio: d.propio});
  const sig = J[S.sel + 1];
  return `<p class="lead">${d.propio ? (d.esMejor ? 'Muy bien: es la misma jugada que elige Stockfish.' : 'Buena jugada: no perdiste ventaja.') : 'Jugada del rival sin errores.'} Después de ella la posición queda ${chip(v)} para ti.</p>
    ${htmlMotivos(ms)}
    ${sig ? `<p class="real real-neutro">En tu partida ${sig.color === YO ? 'jugaste' : 'el rival respondió'} ${esc(sig.etiqueta)}.</p>` : ''}
    ${htmlComoLoSabe(d, null)}`;
}

function veredictoIdea(evIdea, d){
  const pi = X.puntos(evIdea, YO), pb = X.puntos(d.antes, YO), pj = X.puntos(d.despues, YO);
  const s = d.propio ? 1 : -1;
  if((pb - pi) * s <= 30) return {cls: 'ok', txt: '¡Tan buena como la mejor!'};
  if((pi - pj) * s >= 50) return {cls: 'medio', txt: 'Mejor que la que jugaste, pero hay algo mejor.'};
  return {cls: 'no', txt: 'No mejora la que jugaste.'};
}

function pasoMejor(d){
  if(!d.antes || !d.mejorUci) return `<p class="cargando"><span class="spin" aria-hidden="true"></span>Stockfish todavía no llega a esta jugada.</p>`;
  const mejor = etq(d.j.fenAntes, d.mejorUci);
  if(d.esMejor) return `<p class="lead">✓ ${esc(d.j.etiqueta)} ya era la mejor jugada según Stockfish.</p>${htmlMotivos(X.motivos(X.conceptos(d.j.fenAntes, d.mejorUci), {propio: d.propio}))}`;
  const ideas = (g.intentos[S.sel] || []).map(u => {
    const m = movDe(d.j.fenAntes, u);
    if(!m) return '';
    pedirEval(m.fen);
    const e = EVS.get(m.fen);
    const r = e ? veredictoIdea(e, d) : null;
    return `<li><b>${esc(m.etiqueta)}</b> ${e ? chip(verd(e)) : '<span class="spin" aria-hidden="true"></span>'} ${r ? `<span class="idea-${r.cls}">${r.txt}</span>` : ''}</li>`;
  }).join('');
  if(!g.revelado[S.sel]){
    const v = S.vista;
    return `<p class="lead">¿Encuentras algo mejor que ${esc(d.j.etiqueta)}?</p>
      <p>El tablero muestra la posición de <b>antes</b> de tu jugada. Mueve una pieza para probar tu idea y Stockfish te dirá qué tal es. Pensarla tú primero ayuda a recordarla.</p>
      ${ideas ? `<ul class="ideas">${ideas}</ul>` : ''}
      <div class="acciones">
        ${v && v.tipo === 'intento' && v.paso ? '<button type="button" class="btn-sec" data-acc="otra">Probar otra jugada</button>' : ''}
        <button type="button" class="btn-prim" data-acc="revelar">Mostrar la mejor jugada</button>
      </div>`;
  }
  const c = X.conceptos(d.j.fenAntes, d.mejorUci);
  const linea = X.seguir(d.j.fenAntes, d.antes.pv, 6).jugadas;
  return `<p class="lead">Era mejor <b>${esc(mejor)}</b>: la posición seguía ${chip(verd(d.antes))}. Con ${esc(d.j.etiqueta)} quedaba ${chip(verd(d.despues))}.</p>
    ${htmlMotivos(X.motivos(c, {propio: d.propio}))}
    <p class="sub">Cómo seguiría (toca una jugada para verla):</p>
    <div class="linea">${linea.map((m, k) => `<button type="button" class="pchip ${m.color === YO ? 'yo' : 'riv'} ${S.vista && S.vista.tipo === 'mejor' && S.vista.paso === k + 1 ? 'on' : ''}" data-acc="linpaso-mejor" data-arg="${k + 1}">${esc(m.etiqueta)}</button>`).join('')}</div>
    ${ideas ? `<p class="sub">Tus intentos:</p><ul class="ideas">${ideas}</ul>` : ''}`;
}

function criterio(prop, uci, d){
  const c = X.conceptos(d.j.fenAntes, uci);
  if(!c) return {txt: '', n: 0};
  if(prop === 'atacar') return c.ataca.length ? {txt: 'Ataca ' + X.lista(c.ataca.map(a => X.el(a.tipo) + ' de ' + a.sq)), n: c.ataca.length + (c.jaque ? 1 : 0)} : {txt: c.jaque ? 'Da jaque' : 'No ataca piezas', n: c.jaque ? 1 : 0};
  if(prop === 'defender') return c.peligro.length ? {txt: 'Deja en peligro ' + X.lista(c.peligro.map(p => X.el(p.tipo) + ' de ' + p.sq)), n: -c.peligro.length} : {txt: '✓ Ninguna pieza en peligro', n: 0};
  if(prop === 'mejorar'){
    if(!c.movilidad) return {txt: c.m.piece === 'p' ? 'Mueve un peón' : 'Mueve el rey', n: 0};
    const dd = c.movilidad.despues - c.movilidad.antes;
    return {txt: `${X.cap(X.el(c.m.piece))} pasa de ${c.movilidad.antes} a ${c.movilidad.despues} casillas`, n: dd};
  }
  const m = X.motivos(c, {propio: d.propio})[0];
  return {txt: m ? m.txt : '', n: 0};
}

function pasoComparar(d){
  if(!d.despues) return `<p class="cargando"><span class="spin" aria-hidden="true"></span>Stockfish todavía no llega a esta jugada.</p>`;
  const prop = g.proposito[S.sel] || null;
  const ops = opcionesComparar(S.sel);
  const cand = S.cand[S.sel];
  const cards = ops.map(o => {
    const v = o.ev ? verd(o.ev) : null;
    const cr = criterio(prop || 'nada', o.uci, d);
    const resp = o.respuestaUci ? etq(movDe(d.j.fenAntes, o.uci).fen, o.respuestaUci) : '';
    return `<button type="button" class="cj ${S.comp === o.key ? 'on' : ''} ${o.mejor ? 'mejor' : ''} ${o.key === 'tuya' ? 'tuya' : ''}" data-acc="comp" data-arg="${esc(o.key)}" aria-pressed="${S.comp === o.key}">
      <span class="cj-tag">${esc(o.tag)}${o.tuIdea ? ' · también la probaste' : ''}</span>
      <b class="cj-san">${esc(etq(d.j.fenAntes, o.uci))}</b>
      ${v ? chip(v) : '<span class="cargando"><span class="spin" aria-hidden="true"></span>evaluando</span>'}
      ${cr.txt ? `<span class="cj-crit">${esc(cr.txt)}</span>` : ''}
      ${resp ? `<span class="cj-resp">Respuesta: ${esc(resp)}</span>` : ''}
    </button>`;
  }).join('');
  // Conclusión según el objetivo del jugador (Tarea 2.3.2).
  let concl = '';
  const listos = ops.filter(o => o.ev);
  if(listos.length > 1){
    const mejor = listos.reduce((a, b) => X.puntos(b.ev, YO) * (d.propio ? 1 : -1) > X.puntos(a.ev, YO) * (d.propio ? 1 : -1) ? b : a);
    const tuya = ops[0];
    if(prop && prop !== 'nada'){
      const limite = X.puntos(mejor.ev, YO) * (d.propio ? 1 : -1) - 80;
      const validas = listos.filter(o => X.puntos(o.ev, YO) * (d.propio ? 1 : -1) >= limite);
      const gana = validas.map(o => ({o, n: criterio(prop, o.uci, d).n})).sort((a, b) => b.n - a.n)[0].o;
      const obj = PROPOSITOS.find(p => p.id === prop).txt.toLowerCase();
      if(gana.key === 'tuya') concl = `Para ${obj}, tu jugada ya era una buena elección.`;
      else concl = `Para ${obj}, <b>${esc(etq(d.j.fenAntes, gana.uci))}</b> cumple tu objetivo (${esc(criterio(prop, gana.uci, d).txt.toLowerCase())}) y deja la posición ${chip(verd(gana.ev))}. ${tuya.ev ? `Con ${esc(d.j.etiqueta)} quedaba ${chip(verd(tuya.ev))}.` : ''}`;
    } else if(mejor.key !== 'tuya') concl = `La que mejor conserva tu posición es <b>${esc(etq(d.j.fenAntes, mejor.uci))}</b> (${chip(verd(mejor.ev))}). Dinos qué buscabas para comparar según tu objetivo.`;
    else concl = 'Tu jugada es la que mejor conserva la posición.';
  }
  return `<p class="q">¿Qué buscabas con ${esc(d.j.etiqueta)}?</p>
    <div class="seg" role="radiogroup" aria-label="Tu objetivo">${PROPOSITOS.map(p => `<button type="button" class="segb" role="radio" data-acc="proposito" data-arg="${p.id}" aria-checked="${prop === p.id}">${p.txt}</button>`).join('')}</div>
    <div class="cjs">${cards}${cand === 'cargando' ? '<div class="cj fantasma"><span class="spin" aria-hidden="true"></span>Stockfish busca alternativas…</div>' : ''}</div>
    ${concl ? `<p class="concl">${concl}</p>` : ''}
    <p class="sub">¿Otra jugada en mente? <button type="button" class="link" data-acc="mi-jugada">Pruébala en el tablero</button> y aparecerá aquí.</p>`;
}

function pasoSigue(d){
  if(!d.despues) return `<p class="cargando"><span class="spin" aria-hidden="true"></span>Stockfish todavía no llega a esta jugada.</p>`;
  const l = X.seguir(d.j.fenDespues, d.despues.pv, 8).jugadas;
  const partida = J.slice(S.sel + 1, S.sel + 9);
  const enLinea = S.vista && S.vista.tipo === 'linea';
  return `<p class="sub">Lo que espera Stockfish después de ${esc(d.j.etiqueta)}:</p>
    <div class="linea">${l.map((m, k) => `<button type="button" class="pchip ${m.color === YO ? 'yo' : 'riv'} ${enLinea && S.vista.paso === k + 1 ? 'on' : ''}" data-acc="linpaso-linea" data-arg="${k + 1}">${esc(m.etiqueta)}</button>`).join('') || '<span class="nota">Sin continuación.</span>'}</div>
    <p class="nota">Avanza con ‹ › debajo del tablero o con las flechas del teclado.</p>
    <p class="sub">Lo que pasó en tu partida:</p>
    <div class="linea">${partida.map(j => `<button type="button" class="pchip ${j.color === YO ? 'yo' : 'riv'}" data-acc="ir" data-arg="${j.indice}">${esc(j.etiqueta)}</button>`).join('') || '<span class="nota">La partida terminó aquí.</span>'}</div>`;
}

function htmlRevision(){
  if(S.sel < 0) return htmlBienvenida();
  const d = datos(S.sel), f = d.f;
  const l = listaErrores(), pos = l.findIndex(x => x.index === S.sel);
  const badge = f ? `<span class="badge ${CLASE[f.kind]}">${SIMBOLO[f.kind]} ${f.kind}${f.propio ? '' : ' del rival'}</span>`
    : d.despues ? `<span class="badge bien">✓ ${d.esMejor ? 'Mejor jugada' : 'Sin errores'}</span>` : '';
  const cambio = d.antes && d.despues ? `<div class="cambio" aria-label="Cómo cambió la posición">${chip(verd(d.antes))}<span aria-hidden="true">→</span>${chip(verd(d.despues))}</div>` : '';
  const cuerpo = {que: pasoQue, mejor: pasoMejor, comparar: pasoComparar, sigue: pasoSigue}[S.paso](d);
  return `<article class="rev">
    <header class="rev-cab">
      <div class="rev-l1">${badge}${pos >= 0 ? `<span class="rev-n">Error ${pos + 1} de ${l.length}</span>` : ''}${f && f.propio && g.revisados[S.sel] ? '<span class="rev-hecho">✓ Revisado</span>' : ''}</div>
      <h3>${esc(d.j.etiqueta)} <small>${d.propio ? 'tu jugada' : 'jugada del rival'}</small></h3>
      ${cambio}
    </header>
    <div class="pasos" role="tablist" aria-label="Preguntas sobre esta jugada">${PASOS.map((p, k) => `<button type="button" role="tab" class="pt" data-acc="paso" data-arg="${p.id}" aria-selected="${S.paso === p.id}"><span class="pt-n">${k + 1}</span>${p.txt}</button>`).join('')}</div>
    <div class="paso" role="tabpanel">${cuerpo}</div>
    <footer class="rev-pie">
      <button type="button" class="btn-sec" data-acc="error" data-arg="-1" ${l.length && (pos > 0 || (pos < 0 && l.some(x => x.index < S.sel))) ? '' : 'disabled'}>‹ Error anterior</button>
      <button type="button" class="btn-prim" data-acc="error" data-arg="1" ${l.length && (pos >= 0 ? pos < l.length - 1 : l.some(x => x.index > S.sel)) ? '' : 'disabled'}>Siguiente error ›</button>
    </footer>
  </article>`;
}

// ---------- Conversación (el «chat» de la IA, anclado a la jugada) ----------
const hiloKey = () => S.sel < 0 ? 'g' : String(S.sel);
function sugerencias(){
  if(S.sel < 0) return ['¿Cuál fue mi peor error?', '¿Qué significa Cxd5?', '¿Cómo uso IAjedrez?'];
  const d = datos(S.sel), f = d.f, out = [];
  if(f && f.propio){
    out.push(`¿Por qué ${d.j.etiqueta} fue un error?`);
    out.push('¿Qué debí jugar?');
    const ex = X.error(f);
    if(ex && ex.real && !ex.rivalAcerto) out.push('¿Por qué el rival no lo aprovechó?');
    else { const c = S.cand[S.sel]; if(Array.isArray(c) && c[1]) out.push(`¿Y si jugaba ${etq(d.j.fenAntes, c[1].uci).replace(/^\d+\.+\s*/, '')}?`); else out.push('¿Cómo sigue?'); }
  } else if(f){ out.push('¿Qué pude aprovechar?', '¿Cómo sigue?'); }
  else out.push(`¿Fue buena ${d.j.etiqueta}?`, '¿Qué otra jugada había?', '¿Cómo sigue?');
  return out.slice(0, 3);
}

// Busca a qué jugada de la partida se refiere la pregunta: «15. Db3», «la 15», «Db3».
function buscarJugada(q){
  const m = q.match(/(\d+)\s*(\.\.\.|…|\.)\s*([RDTACKQBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[RDTACQBN])?|[O0]-[O0](?:-[O0])?)/);
  if(m){
    const n = +m[1], negras = m[2] !== '.', tok = m[3].replace(/0/g, 'O');
    for(const i of [(n - 1) * 2 + (negras ? 1 : 0), (n - 1) * 2 + (negras ? 0 : 1)]){
      const j = J[i];
      if(j && (j.sanEs.replace(/[+#]/g, '') === tok || j.san.replace(/[+#]/g, '') === tok)) return i;
    }
  }
  const m2 = q.match(/\b(?:jugada|la)\s+(\d+)\b/i);
  if(m2){ const i = (+m2[1] - 1) * 2 + (YO === 'b' ? 1 : 0); if(J[i]) return i; }
  for(const tok of tokens(q)){
    const t = tok.replace(/[+#]/g, '');
    const hits = J.filter(j => j.sanEs.replace(/[+#]/g, '') === t);
    if(hits.length){
      const mias = hits.filter(j => j.color === YO), cand = mias.length ? mias : hits;
      return cand.reduce((a, b) => Math.abs(b.indice - S.sel) < Math.abs(a.indice - S.sel) ? b : a).indice;
    }
  }
  return null;
}

function clasificar(q, idx){
  const low = q.toLowerCase();
  const toks = tokens(q);
  const ref = idx >= 0 ? J[idx] : null;
  const otras = ref ? toks.filter(t => t.replace(/[+#]/g, '') !== ref.sanEs.replace(/[+#]/g, '') && t.replace(/[+#]/g, '') !== ref.san.replace(/[+#]/g, '')) : toks;
  if(/(c[oó]mo (uso|funciona)|ayuda|qu[eé] puedes|qu[eé] sabes)/.test(low)) return {kind: 'ayuda'};
  if(/(peor|m[aá]s grave|mayor) error|d[oó]nde perd[ií]|en qu[eé] me equivoqu/.test(low)) return {kind: 'peor'};
  if(/(notaci[oó]n|qu[eé] significa|c[oó]mo se lee|qu[eé] quiere decir)/.test(low)) return {kind: 'notacion', toks};
  if(/(prob(ar|emos|ar[ée])|reproduc|secuencia|ponla|ponlo en el tablero)/.test(low) && toks.length) return {kind: 'probar'};
  if(idx >= 0 && otras.length && /(y si|qu[eé] pasa(ba|r[ií]a)? si|en vez de|en lugar de|compar|si jugaba|si hubiera|era mejor|ser[ií]a mejor|o\s+[RDTAC]?[a-h])/.test(low)) return {kind: 'alt', tok: otras[0]};
  if(idx >= 0 && /(quer[ií]a|buscaba|intentaba|mi plan|mi idea|mi objetivo)/.test(low)) return {kind: 'objetivo', prop: /atac|amenaz|presion/.test(low) ? 'atacar' : /defen|proteg|salv|cubr/.test(low) ? 'defender' : /mejor|activ|desarroll|coloc|centr/.test(low) ? 'mejorar' : null};
  if(idx >= 0 && /(rival|no me (comi|captur|tom)|no (lo )?aprovech|respond|contest|qu[eé] pude aprovechar)/.test(low)) return {kind: 'rival'};
  if(idx >= 0 && /(mejor|deb[ií]|qu[eé] (pod[ií]a |deb[ií]a |ten[ií]a que )?(jugar|hacer|mover)|alternativa|otra jugada|recomiend)/.test(low) && !/fue buena/.test(low)) return {kind: 'mejor'};
  if(idx >= 0 && /(sigue|segu[ií]a|contin[uú]|despu[eé]s|l[ií]nea|y luego)/.test(low)) return {kind: 'sigue'};
  if(idx >= 0 && /(por ?qu[eé]|qu[eé] pas[oó]|error|mal[ao]?\b|fall|perd[ií]|equivoq|fue buena|estuvo bien|buena jugada)/.test(low)) return {kind: 'porque'};
  if(idx >= 0 && otras.length === 1 && q.trim().length < 12) return {kind: 'alt', tok: otras[0]};
  return {kind: 'nada'};
}

function preguntar(texto){
  const q = String(texto || '').trim();
  if(!q) return;
  // Si la pregunta nombra otra jugada de la partida, la respuesta se ancla a esa jugada (salvo dudas de notación).
  const ref = /(notaci[oó]n|qu[eé] significa|c[oó]mo se lee|qu[eé] quiere decir)/i.test(q) ? null : buscarJugada(q);
  if(ref !== null && ref !== S.sel) seleccionar(ref);
  const idx = S.sel;
  const c = clasificar(q, idx);
  const e = {q, idx, ...c};
  if(c.kind === 'alt'){
    const r = leerJugadas(c.tok, J[idx].fenAntes);
    if(r.ok.length){ e.uci = r.ok[0]; registrarIdea(idx, e.uci); pedirEval(movDe(J[idx].fenAntes, e.uci).fen); }
  }
  if(c.kind === 'objetivo' && c.prop){ g.proposito[idx] = c.prop; }
  if(c.kind === 'probar'){ e.ok = reproducir(q); }
  if(c.kind === 'peor'){
    const mios = misErrores();
    const peor = mios.slice().sort((a, b) => X.puntos(b.antes, YO) - X.puntos(b.despues, YO) - (X.puntos(a.antes, YO) - X.puntos(a.despues, YO)))[0];
    if(peor){ e.idx = peor.index; seleccionar(peor.index); }
  }
  const k = e.idx < 0 ? 'g' : String(e.idx);
  (g.hilos[k] = g.hilos[k] || []).push(e);
  if(g.hilos[k].length > 20) g.hilos[k].shift();
  guardar();
  render();
  const hilo = $('hilo');
  if(hilo && hilo.lastElementChild) hilo.lastElementChild.scrollIntoView({block: 'nearest', behavior: 'smooth'});
}

const boton = (txt, acc, arg) => `<button type="button" class="mini" data-acc="${acc}" ${arg !== undefined ? `data-arg="${esc(arg)}"` : ''}>${esc(txt)}</button>`;
const NOTA = {R: 'el rey', D: 'la dama', T: 'una torre', A: 'un alfil', C: 'un caballo'};
function explicarNotacion(tok){
  const t = tok.replace(/^0/, 'O');
  if(/^O-O-O/.test(t)) return `<b>${esc(tok)}</b>: enroque largo (el rey va hacia la columna c).`;
  if(/^O-O/.test(t)) return `<b>${esc(tok)}</b>: enroque corto (el rey va hacia la columna g).`;
  const m = t.match(/^([RDTAC])?([a-h])?([1-8])?(x)?([a-h][1-8])(=?([DTAC]))?([+#])?/);
  if(!m) return `<b>${esc(tok)}</b>: no la reconozco como jugada.`;
  const pieza = m[1] ? NOTA[m[1]] : 'un peón';
  let s = `<b>${esc(tok)}</b>: ${pieza}${m[1] ? ` (${m[1]})` : ''} ${m[4] ? 'captura en' : 'va a'} la casilla <b>${m[5]}</b>`;
  if(m[7]) s += ` y se convierte en ${NOTA[m[7]]}`;
  if(m[8] === '+') s += '; el «+» significa jaque';
  if(m[8] === '#') s += '; el «#» significa jaque mate';
  return s + '.';
}

function responderHTML(e){
  const idx = e.idx, d = idx >= 0 ? datos(idx) : null;
  const esperar = `<p class="cargando"><span class="spin" aria-hidden="true"></span>Stockfish todavía está analizando esa parte de la partida. La respuesta aparecerá aquí sola.</p>`;
  let ent = '', html = '';
  const lbl = d ? d.j.etiqueta : '';
  switch(e.kind){
    case 'ayuda':
      ent = 'Entendí: quieres saber qué puedes preguntar.';
      html = `<p>Puedo responder sobre cualquier jugada de tu partida: por qué fue un error, qué debiste jugar, qué pasa si jugabas otra («¿y si jugaba Ae3?»), qué hizo o pudo hacer el rival, cómo sigue y qué significa una notación. También puedo reproducir jugadas escritas en el tablero («probar Cxd5 Axd5»).</p>`;
      break;
    case 'peor': {
      if(!S.listo && !misErrores().length){ ent = 'Entendí: quieres ver tu peor error.'; html = esperar; break; }
      const f = fila(idx);
      ent = 'Entendí: quieres ver el error que más te costó.';
      html = f ? `<p>Fue <b>${esc(lbl)}</b>: la posición pasó de ${chip(verd(d.antes))} a ${chip(verd(d.despues))}. ${esc(X.quePaso(X.error(f), true))}</p>` : '<p>Stockfish no encontró errores tuyos.</p>';
      break;
    }
    case 'notacion': {
      ent = 'Entendí: quieres saber cómo se lee una jugada.';
      const toks = e.toks && e.toks.length ? e.toks : (d ? [d.j.sanEs] : []);
      html = `${toks.length ? `<ul class="nota-l">${toks.slice(0, 4).map(t => `<li>${explicarNotacion(t)}</li>`).join('')}</ul>` : ''}<p class="nota">Letras: R rey, D dama, T torre, A alfil, C caballo; sin letra es un peón. La «x» es captura. «15.» es la jugada 15 de blancas y «15...» la de negras.</p>`;
      break;
    }
    case 'probar':
      ent = 'Entendí: quieres reproducir esas jugadas en el tablero.';
      html = e.ok === false ? `<p>No pude reproducirlas: ${esc(S.msgExp || 'revisa la notación.')}</p>` : '<p>Listo: están en el tablero, en una línea aparte. Avanza con ‹ › y mira qué ocurre en cada paso.</p>';
      break;
    case 'alt': {
      if(!e.uci){ ent = `Entendí: quieres comparar ${lbl} con «${e.tok}».`; html = `<p>«${esc(e.tok)}» no es una jugada legal en la posición de antes de ${esc(lbl)}. Le tocaba a las ${COLOR(d.j.color)}.</p>`; break; }
      const m = movDe(d.j.fenAntes, e.uci);
      ent = `Entendí: quieres comparar ${lbl} con ${m.etiqueta}, desde la misma posición.`;
      const ev = EVS.get(m.fen);
      if(!ev || !d.despues){ pedirEval(m.fen); html = `<p class="cargando"><span class="spin" aria-hidden="true"></span>Stockfish está evaluando ${esc(m.etiqueta)}…</p>`; break; }
      const r = veredictoIdea(ev, d);
      const ms = X.motivos(X.conceptos(d.j.fenAntes, e.uci), {propio: d.propio}).slice(0, 2);
      html = `<p>Con <b>${esc(m.etiqueta)}</b> la posición quedaba ${chip(verd(ev))}; con ${esc(lbl)}, ${chip(verd(d.despues))}. <b>${r.txt}</b></p>${htmlMotivos(ms)}${ev.mejor ? `<p>El rival respondería ${esc(etq(m.fen, ev.mejor))}.</p>` : ''}<div class="acciones">${boton('Verlas lado a lado', 'comp-idea', e.uci)}</div>`;
      break;
    }
    case 'objetivo': {
      const p = PROPOSITOS.find(x => x.id === e.prop);
      ent = p ? `Entendí: con ${lbl} querías ${p.txt.toLowerCase()}.` : `Entendí: me cuentas qué buscabas con ${lbl}.`;
      html = p ? `<p>Lo tendré en cuenta al comparar tus opciones: verás cuál cumple mejor ese objetivo sin empeorar tu posición.</p><div class="acciones">${boton('Comparar según mi objetivo', 'paso', 'comparar')}</div>`
        : `<p>¿Cuál de estos se parece más a lo que buscabas?</p><div class="seg">${PROPOSITOS.map(x => `<button type="button" class="segb" data-acc="proposito" data-arg="${x.id}">${x.txt}</button>`).join('')}</div>`;
      break;
    }
    case 'rival': {
      if(!d.despues){ ent = `Entendí: quieres saber qué hizo el rival después de ${lbl}.`; html = esperar; break; }
      const f = d.f;
      ent = `Entendí: quieres saber qué hizo el rival después de ${lbl} y qué podía hacer.`;
      if(f){
        const ex = X.error(f), real = X.enLaPartida(ex, f.propio);
        const fr = ex.real ? fila(ex.real.indice) : null;
        html = `<p>${esc(X.quePaso(ex, f.propio))}</p><p class="real real-${real.tipo}">${esc(real.txt)}</p>${f.propio && !ex.rivalAcerto && fr ? `<p>Su jugada también fue un error (${SIMBOLO[fr.kind]} ${esc(fr.kind)}). El motor no puede saber por qué no lo vio: solo que la amenaza era real.</p>` : ''}<div class="acciones">${boton('Ver ambas flechas', 'paso', 'que')}</div>`;
      } else {
        const sig = J[idx + 1];
        html = sig ? `<p>En tu partida ${sig.color === YO ? 'jugaste' : 'el rival respondió'} ${esc(sig.etiqueta)}. ${d.despues.mejor && d.despues.mejor.slice(0, 4) === sig.from + sig.to ? 'Era la mejor respuesta según Stockfish.' : 'Stockfish prefería ' + esc(etq(d.j.fenDespues, d.despues.mejor)) + '.'}</p>` : '<p>La partida terminó con esta jugada.</p>';
      }
      break;
    }
    case 'mejor': {
      if(!d.antes || !d.mejorUci){ ent = `Entendí: quieres saber qué debiste jugar en lugar de ${lbl}.`; html = esperar; break; }
      ent = `Entendí: quieres saber qué ${d.propio ? 'debiste' : 'debió'} jugar en lugar de ${lbl}.`;
      if(d.esMejor){ html = `<p>${esc(lbl)} ya era la mejor jugada según Stockfish.</p>`; break; }
      if(!g.revelado[idx] && d.propio){ html = `<p>¿Quieres intentarlo primero? Pensarla tú ayuda a recordarla.</p><div class="acciones">${boton('Intentarlo en el tablero', 'paso', 'mejor')}${boton('Muéstramela ya', 'revelar')}</div>`; break; }
      const mejor = etq(d.j.fenAntes, d.mejorUci);
      html = `<p>Era mejor <b>${esc(mejor)}</b> (${chip(verd(d.antes))}).</p>${htmlMotivos(X.motivos(X.conceptos(d.j.fenAntes, d.mejorUci), {propio: d.propio}).slice(0, 2))}<div class="acciones">${boton('Verla en el tablero', 'paso', 'mejor')}</div>`;
      break;
    }
    case 'sigue': {
      if(!d.despues){ ent = `Entendí: quieres ver cómo sigue después de ${lbl}.`; html = esperar; break; }
      ent = `Entendí: quieres ver cómo sigue la partida después de ${lbl}.`;
      const l = X.seguir(d.j.fenDespues, d.despues.pv, 6).jugadas;
      html = `<p>Según Stockfish: ${esc(l.map(m => m.etiqueta).join(' '))}.</p><div class="acciones">${boton('Verla paso a paso', 'paso', 'sigue')}</div>`;
      break;
    }
    case 'porque': {
      if(!d.despues){ ent = `Entendí: quieres saber qué pasó con ${lbl}.`; html = esperar; break; }
      const f = d.f;
      if(f){
        const ex = X.error(f);
        ent = `Entendí: quieres saber por qué ${lbl} fue ${f.propio ? 'un error' : 'un error del rival'}.`;
        html = `<p>${esc(X.quePaso(ex, f.propio))}</p>${htmlMotivos(X.motivos(ex.conceptos, {propio: f.propio}).filter(m => m.tipo === 'mal').slice(0, 1))}<div class="acciones">${boton('Verlo en el tablero', 'paso', 'que')}${f.propio ? boton('¿Qué debí jugar?', 'preguntar', '¿Qué debí jugar?') : ''}</div>`;
      } else {
        ent = `Entendí: quieres saber si ${lbl} fue una buena jugada.`;
        html = `<p>Sí: ${esc(lbl)} no perdió ventaja. La posición quedó ${chip(verd(d.despues))} para ti.${d.esMejor ? ' Es la misma jugada que elige Stockfish.' : ''}</p>`;
      }
      break;
    }
    default:
      ent = 'No estoy seguro de haber entendido.';
      html = `<p>Todavía no sé responder eso. Puedo ayudarte con estas preguntas sobre ${d ? esc(lbl) : 'tu partida'}:</p><div class="acciones">${sugerencias().map(s => boton(s, 'preguntar', s)).join('')}</div>`;
  }
  return {ent, html};
}

function htmlHilo(){
  const h = g.hilos[hiloKey()] || [];
  if(!h.length) return '';
  return `<section class="hilo-sec" aria-label="Tus preguntas"><h4>Tus preguntas sobre ${S.sel < 0 ? 'la partida' : esc(J[S.sel].etiqueta)}</h4><div id="hilo" class="hilo" aria-live="polite">${h.map((e, k) => {
    const r = responderHTML(e);
    return `<div class="msg"><p class="msg-q">${esc(e.q)}</p><div class="msg-a"><p class="ent">${esc(r.ent)}${e.kind !== 'nada' ? ` <button type="button" class="link" data-acc="no-era" data-arg="${k}">No era eso</button>` : ''}</p>${S.menu === k ? `<div class="acciones">${sugerencias().map(s => boton(s, 'preguntar', s)).join('')}</div>` : ''}${r.html}</div></div>`;
  }).join('')}</div></section>`;
}

// ---------- Render general ----------
function render(){
  const pill = $('estado-motor');
  pill.innerHTML = S.listo ? '<span class="dot ok" aria-hidden="true"></span>Análisis listo' : `<span class="spin" aria-hidden="true"></span>${esc(S.estado)}`;
  $('grafica').innerHTML = htmlGrafica();
  $('lista').innerHTML = htmlLista();
  $('modo').innerHTML = htmlModo();
  dibujarTablero();
  $('nav').innerHTML = htmlNav();
  $('exp').innerHTML = htmlExplorar();
  $('errores').innerHTML = htmlErrores();
  $('revision').innerHTML = htmlRevision() + htmlHilo();
  $('chat-sug').innerHTML = sugerencias().map(s => `<button type="button" class="sug" data-acc="preguntar" data-arg="${esc(s)}">${esc(s)}</button>`).join('');
  $('chat-ctx').textContent = S.sel < 0 ? 'Sobre la partida' : 'Sobre ' + J[S.sel].etiqueta;
  if(S.ultimoScroll !== S.sel){
    S.ultimoScroll = S.sel;
    const on = $('lista').querySelector('.jug.on');
    if(on) on.scrollIntoView({block: 'nearest'});
    $('revision').scrollTop = 0;
  }
}

// ---------- Eventos ----------
document.addEventListener('click', e => {
  const b = e.target.closest('[data-acc]');
  if(!b || b.disabled) return;
  const a = b.dataset.acc, arg = b.dataset.arg;
  switch(a){
    case 'ir': seleccionar(+arg); break;
    case 'mover': mover(+arg); break;
    case 'paso': irPaso(arg); break;
    case 'salir': salirVista(); break;
    case 'error': errorRelativo(+arg); break;
    case 'revelar': g.revelado[S.sel] = true; g.revisados[S.sel] = true; guardar(); S.paso = 'mejor'; prepararPaso(); render(); break;
    case 'otra': if(S.vista && S.vista.tipo === 'intento'){ S.vista.jugadas = []; S.vista.paso = 0; render(); } break;
    case 'linpaso': if(S.vista){ S.vista.paso = +arg; S.pick = null; render(); } break;
    case 'linpaso-mejor': if(!S.vista || S.vista.tipo !== 'mejor'){ S.paso = 'mejor'; prepararPaso(); } if(S.vista){ S.vista.paso = +arg; } render(); break;
    case 'linpaso-linea': if(!S.vista || S.vista.tipo !== 'linea'){ S.paso = 'sigue'; prepararPaso(); } if(S.vista){ S.vista.paso = +arg; } render(); break;
    case 'deshacer': if(S.vista && S.vista.paso){ S.vista.jugadas = S.vista.jugadas.slice(0, S.vista.paso - 1); S.vista.paso--; render(); } break;
    case 'jugar-sug': jugarUsuario(arg); break;
    case 'esperar': if(S.vista){ S.vista.esperado = S.vista.esperado === arg ? null : arg; render(); } break;
    case 'comp': mostrarComparacion(arg); render(); break;
    case 'comp-idea': S.paso = 'comparar'; cargarCandidatas(S.sel); compararUci(arg); render(); break;
    case 'mi-jugada': { const d = datos(S.sel); S.vista = {tipo: 'comparar', titulo: 'Mueve una pieza para comparar con ' + d.j.etiqueta, fen0: d.j.fenAntes, jugadas: [], paso: 0, editable: false}; S.comp = null; render(); break; }
    case 'proposito': if(S.sel >= 0){ g.proposito[S.sel] = g.proposito[S.sel] === arg ? null : arg; guardar(); if(S.paso !== 'comparar'){ S.paso = 'comparar'; prepararPaso(); } render(); } break;
    case 'flecha': S.flechasQue[arg] = !S.flechasQue[arg]; render(); break;
    case 'probar-aqui': { const fen = fenActual(); S.vista = {tipo: 'explorar', titulo: 'Probando tú desde ' + (S.sel < 0 ? 'el inicio' : J[S.sel].etiqueta), fen0: fen, jugadas: [], paso: 0, editable: true, esperado: null}; S.msgExp = `Le toca a las ${COLOR(turnoDe(fen))}: mueve sus piezas para comprobar la amenaza o buscar una defensa.`; render(); break; }
    case 'preguntar': preguntar(arg); break;
    case 'no-era': S.menu = S.menu === +arg ? null : +arg; render(); break;
  }
});
$('graf-wrap').addEventListener('click', e => {
  if(e.target.closest('[data-acc]')) return;
  const area = $('graf-area');
  if(!area) return;
  const r = area.getBoundingClientRect();
  const k = Math.round((e.clientX - r.left) / r.width * J.length);
  seleccionar(Math.max(0, Math.min(J.length, k)) - 1);
});
$('ver-rival').addEventListener('change', e => { S.verRival = e.target.checked; render(); });
$('exp-form').addEventListener('submit', e => {
  e.preventDefault();
  const campo = $('exp-txt');
  if(reproducir(campo.value)) campo.value = '';
});
$('chat').addEventListener('submit', e => { e.preventDefault(); const c = $('pregunta'); preguntar(c.value); c.value = ''; });
$('pregunta').addEventListener('keydown', e => {
  if(e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); $('chat').requestSubmit(); }
});
document.addEventListener('keydown', e => {
  if(e.target.closest('input, textarea, select') || document.querySelector('dialog[open]')) return;
  if(e.key === 'ArrowLeft'){ e.preventDefault(); mover(-1); }
  else if(e.key === 'ArrowRight'){ e.preventDefault(); mover(1); }
  else if(e.key === 'Escape' && S.vista){ e.preventDefault(); salirVista(); }
});

// ---------- Cabecera de la partida ----------
(function cabecera(){
  const res = P.resultado;
  const gano = res === '1-0' ? 'w' : res === '0-1' ? 'b' : null;
  const resTxt = !res ? '' : res.includes('1/2') || res.includes('½') ? 'Tablas' : gano === YO ? 'Ganaste' : 'Perdiste';
  $('partida-info').innerHTML = `<span class="pi-vs"><b>${esc(nombreYo)}</b> <small>(${/^t[uú]$/i.test(nombreYo) ? '' : 'tú, '}${COLOR(YO)})</small> vs <b>${esc(nombreRival)}</b></span>
    <span class="pi-meta">${[P.ejemplo ? 'Partida de ejemplo' : P.fuente, resTxt, P.fecha].filter(Boolean).map(esc).join(' · ')}${P.url ? ` · <a href="${esc(P.url)}" target="_blank" rel="noopener">ver original</a>` : ''}</span>`;
  $('j-arriba').innerHTML = `<span class="jp ${RIVAL}" aria-hidden="true">♚&#xFE0E;</span><b>${esc(nombreRival)}</b><small>rival · ${COLOR(RIVAL)}</small>`;
  $('j-abajo').innerHTML = `<span class="jp ${YO}" aria-hidden="true">♚&#xFE0E;</span><b>${esc(nombreYo)}</b><small>tú · ${COLOR(YO)}</small>`;
  $('lista-cab').innerHTML = `<span>${YO === 'w' ? '<b>Blancas (tú)</b>' : 'Blancas'}</span><span>${YO === 'b' ? '<b>Negras (tú)</b>' : 'Negras'}</span>`;
})();

// ---------- Conexión con el análisis (analisis.js) ----------
// Las posiciones que ya evaluó el análisis (o la búsqueda de candidatas) se reutilizan: así el panel y la línea
// del tablero muestran la misma evaluación.
function sembrar(fen, ev, pv){
  if(!fen || !ev || (EVS.get(fen))) return;
  EVS.set(fen, {cp: ev.cp, mate: ev.mate, mejor: pv && pv[0] || '', pv: pv || []});
}
function sembrarPartida(){
  S.evals.forEach((e, k) => {
    if(!e) return;
    const fen = k === 0 ? INICIO : J[k - 1].fenDespues;
    sembrar(fen, e, e.pv);
    // Posición tras la mejor jugada: misma evaluación, y su línea sigue desde el segundo movimiento.
    if(k < J.length && e.mejor){ const r = C.jugar(fen, e.mejor); if(r) sembrar(r.fen, e, (e.pv || []).slice(1)); }
  });
}
window.IAJ.app = {
  estado(t, progreso){ S.estado = t; if(progreso !== undefined) S.progreso = progreso; render(); },
  actualizarErrores(filas, estado, evals, listo){
    S.filas = filas; S.evals = evals || S.evals; S.listo = !!listo;
    if(listo) sembrarPartida();
    if(estado) S.estado = estado;
    // Al terminar, si el jugador no eligió nada, se abre su error más temprano.
    if(listo && !S.tocado && S.sel < 0){ const f = misErrores()[0]; if(f){ S.sel = f.index; S.paso = 'que'; } }
    if(S.vista === null && S.paso !== 'que' && S.sel >= 0) prepararPaso();
    render();
  }
};
render();
})();
