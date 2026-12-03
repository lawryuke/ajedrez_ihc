'use strict';
// Revisar: el panel de una jugada con preguntas del jugador, sin cambiar de vista:
//   ¿Qué pasó?  ·  ¿Qué debí jugar?  ·  ¿Y si jugaba otra?  ·  Ver cómo sigue  ·  ¿Qué buscabas?
// Usa el estado de app.js (moves, currentIndex, branch, errorRows…). Este archivo se carga antes que app.js
// y sus funciones solo se llaman al dibujar o al hacer clic, cuando todo ya existe.
let rev = {index: null, modo: null};   // jugada que se revisa y pregunta abierta
let linea = null;                       // «Ver cómo sigue»: {index, jugadas, paso}
let cargandoOtras = false;
const revisados = new Set();            // jugadas en las que el jugador ya abrió alguna pregunta
const buscaba = {};                     // respuesta a «¿Qué buscabas?» por jugada
const BUSCABA = ['Atacar', 'Defender', 'Mejorar una pieza', 'No lo sé'];

const filaDe = i => errorRows.find(x => x.index === i);
const explicacionDe = f => f && window.IAJ.explicar ? IAJ.explicar.error(f) : null;
// Evaluación vista desde el jugador que hizo la jugada: + es bueno para él.
const paraQuien = (cp, color) => { const v = (color === 'w' ? cp : -cp) / 100; return (v > 0 ? '+' : '') + v.toFixed(1).replace('-0.0', '0.0'); };

function estadoAntes(f){
  const v = (moves[f.index].color === 'w' ? 1 : -1) * (f.cpAntes || 0);
  return v > 150 ? 'mantenías la ventaja' : v < -150 ? 'no empeorabas tu posición' : 'la partida seguía pareja';
}

// Al terminar el análisis, si no se eligió nada, se abre el primer error propio.
function abrirPrimerError(){
  if(rev.index === null && OWN_ERRORS.length && /listo|cargado/.test(analisisEstado)) selectMove(OWN_ERRORS[0]);
}

function marcaError(f){ return `<span class="flag ${f.grade === 'danger' ? 'severe' : ''}">${SIMBOLO[f.kind] || ''}</span> <span class="kind ${f.grade}">${f.kind}</span>`; }

function botonesModo(i, f){
  const mia = esMia(i), b = [];
  if(f) b.push(['mejor', mia ? '¿Qué debí jugar?' : '¿Qué debió jugar?']);
  if(mia) b.push(['otras', '¿Y si jugaba otra?']);
  if(f && f.pv && f.pv.length) b.push(['sigue', '▶ Ver cómo sigue']);
  return `<div class="rev-acciones" role="group" aria-label="Preguntas sobre esta jugada">${b.map(([m, t]) =>
    `<button type="button" class="rev-btn" data-rev-modo="${m}" aria-pressed="${rev.modo === m}">${t}</button>`).join('')}${
    EJEMPLO && i === 22 ? '<button type="button" class="rev-btn" data-task="seq">▶ Probar la línea que propone la IA</button>' : ''}</div>`;
}

function panelMejor(f){
  return `<div class="rev-panel"><p>Era mejor <strong>${escapeHTML(f.best)}</strong>: ${estadoAntes(f)}. La flecha verde lo muestra en el tablero.</p></div>`;
}

function panelOtras(i, f){
  if(cargandoOtras) return `<div class="rev-panel"><p>Buscando alternativas con Stockfish…</p></div>`;
  if(compIndex !== i) return `<div class="rev-panel"><p>No se pudieron calcular alternativas.</p></div>`;
  const color = moves[i].color, propia = f && f.cpDespues !== undefined ? ' · ' + paraQuien(f.cpDespues, color) : '';
  const claves = Object.keys(alternatives).slice(0, 3);
  const fichas = [`<button type="button" class="mini ${!branch ? 'on' : ''}" data-rev-alt="">Tu jugada: ${escapeHTML(moves[i].san)}${propia}</button>`,
    ...claves.map(k => `<button type="button" class="mini ${branch === k ? 'on' : ''}" data-rev-alt="${k}">${escapeHTML(alternatives[k].san)} · ${paraQuien(alternatives[k].cp || 0, color)}</button>`)];
  let respuestas = '';
  if(branch && replies[branch] && replies[branch].length){
    const sel = selectedReply();
    respuestas = `<p class="rev-q">¿Qué puede responder el rival a ${escapeHTML(alternatives[branch].san)}?</p><div class="node-actions">${replies[branch].map(r =>
      `<button type="button" class="mini ${sel && sel.id === r.id ? 'on' : ''}" data-rev-r="${r.id}"><span class="rid">${r.id}</span> ${escapeHTML(r.sanSola || r.san)}${r.cp !== undefined ? ' · ' + paraQuien(r.cp, color) : ''}</button>`).join('')}</div>`;
  }
  return `<div class="rev-panel"><p class="rev-q">Toca una jugada para verla en el tablero <span class="src">(evaluación para ti: + es bueno)</span></p><div class="node-actions">${fichas.join('')}</div>${respuestas}</div>`;
}

function panelSigue(){
  if(!linea) return '';
  return `<div class="rev-panel"><p class="rev-q">Cómo seguiría según Stockfish <span class="src">(usa ‹ › debajo del tablero)</span></p><div class="node-actions">${
    linea.jugadas.map((j, k) => `<button type="button" class="mini ${linea.paso === k + 1 ? 'on' : ''}" data-rev-paso="${k + 1}">${escapeHTML(j.numerada)}</button>`).join('')}</div></div>`;
}

function preguntaBuscaba(i){
  const r = buscaba[i];
  return `<div class="rev-buscaba"><p class="rev-q">¿Qué buscabas con ${escapeHTML(moves[i].san)}? <span class="src">(opcional)</span></p>${
    r ? `<p>Anotado: ${r === 'No lo sé' ? 'no lo tenías claro' : 'querías ' + r.charAt(0).toLowerCase() + r.slice(1)}. <button type="button" class="mini" data-rev-buscaba="">Cambiar</button></p>`
      : `<div class="node-actions">${BUSCABA.map(b => `<button type="button" class="mini" data-rev-buscaba="${b}">${b}</button>`).join('')}</div>`}</div>`;
}

// Panel de la jugada que se revisa (va debajo de la tabla de errores).
function tarjetaRevision(){
  const i = rev.index;
  if(i === null || !moves[i]) return `<div class="detail-box">${errorRows.length ? 'Elige un error de la tabla para revisarlo.' : 'Esperando el análisis del motor.'}</div>`;
  const f = filaDe(i), ex = explicacionDe(f), mia = esMia(i);
  const cabeza = `<div class="rev-cabeza"><b>${escapeHTML(moves[i].san)}</b>${f ? ' ' + marcaError(f) : ''}${mia ? '' : ' <span class="src">(rival)</span>'}</div>`;
  const quePasoHtml = f
    ? `<p class="rev-q">¿Qué pasó?</p><p class="rev-frase">${escapeHTML(ex ? ex.frase : '')} ${mia ? 'Pierdes' : 'Pierde'} ${f.perdida} peones de ventaja.</p>`
    : `<p class="rev-frase">${errorRows.length ? 'Stockfish no la marca como error.' : 'Esperando el análisis del motor.'}</p>`;
  const panel = rev.modo === 'mejor' && f ? panelMejor(f) : rev.modo === 'otras' ? panelOtras(i, f) : rev.modo === 'sigue' ? panelSigue() : '';
  const siguiente = OWN_ERRORS.length ? `<div class="rev-pie"><button type="button" class="confirm-btn" data-rev-sig>Siguiente error →</button></div>` : '';
  return `<div class="rev">${cabeza}${quePasoHtml}${botonesModo(i, f)}${panel}${mia && f ? preguntaBuscaba(i) : ''}${siguiente}</div>`;
}

// Abre o cierra una pregunta. Cada una deja el tablero como la necesita.
function modoRevision(modo){
  const i = rev.index; if(i === null) return;
  if(rev.modo === modo) modo = null;
  rev.modo = modo; if(modo) revisados.add(i);
  linea = null; mejorFlecha = null; branch = null; reply = null; seq = null; currentIndex = i;
  const f = filaDe(i);
  if(modo === 'mejor' && f && i > 0){ currentIndex = i - 1; mejorFlecha = {index: i - 1, origen: i, from: f.bestFrom, to: f.bestTo}; }
  if(modo === 'sigue' && f) linea = {index: i, jugadas: IAJ.explicar.seguir(IAJ.partida.jugadas[i].fenDespues, f.pv, 8).jugadas, paso: 0};
  if(modo === 'otras' && compIndex !== i){
    cargandoOtras = true;
    IAJ.comparar.cargar(i).catch(e => console.error(e)).finally(() => { cargandoOtras = false; render(); mostrarRespuesta(); });
  }
  render();
  if(modo) mostrarRespuesta();
}

// Lleva a la vista la respuesta recién abierta (el panel derecho hace scroll por dentro).
function mostrarRespuesta(){ const el = document.querySelector('.rev-panel') || document.querySelector('.rev'); if(el) el.scrollIntoView({block: 'nearest', behavior: 'smooth'}); }

function pasoLinea(d){ if(!linea) return; linea.paso = Math.max(0, Math.min(linea.jugadas.length, linea.paso + d)); render(); }

function siguienteError(){
  if(!OWN_ERRORS.length) return;
  const sig = OWN_ERRORS.find(x => x > (rev.index ?? -1)) ?? OWN_ERRORS[0];
  selectMove(sig); $('results').scrollTop = 0;
}

// Clics del panel. Devuelve true si el clic era suyo.
function accionRevision(btn){
  const ds = btn.dataset;
  if(ds.revModo){ modoRevision(ds.revModo); return true; }
  if(ds.revAlt !== undefined){ branch = ds.revAlt || null; reply = null; currentIndex = rev.index; render(); return true; }
  if(ds.revR){ reply = {cand: branch, id: ds.revR}; render(); return true; }
  if(ds.revPaso){ if(linea){ linea.paso = +ds.revPaso; render(); } return true; }
  if(btn.hasAttribute('data-rev-sig')){ siguienteError(); return true; }
  if(ds.revBuscaba !== undefined){ if(ds.revBuscaba) { buscaba[rev.index] = ds.revBuscaba; revisados.add(rev.index); } else delete buscaba[rev.index]; render(); return true; }
  return false;
}

// Tablero para «Ver cómo sigue»: la posición de cada paso de la línea del motor.
function renderLineaBoard(){
  const L = linea, cur = L.paso ? L.jugadas[L.paso - 1] : null, map = mapFromFEN(cur ? cur.fen : moves[L.index].fen);
  let html = '';
  for(const r of FILAS) for(const file of COLUMNAS){
    const pos = file + r, p = map[pos], dark = ('abcdefgh'.indexOf(file) + r) % 2 === 0;
    html += `<div class="square ${dark ? 'dark' : 'light'} ${cur && pos === cur.from ? 'from' : ''} ${cur && pos === cur.to ? 'to' : ''}" title="${pos}${p ? ' · ' + names[p] : ''}">${p ? `<span class="piece ${p === p.toUpperCase() ? 'white' : 'black'}" aria-hidden="true">${symbols[p]}</span>` : ''}</div>`;
  }
  const m = moves[L.index], list = cur ? [[cur.from, cur.to, 'seq']] : [[m.from, m.to, 'real']];
  lastArrows = list;
  $('board').innerHTML = html + arrowsSvg(list); renderLegend();
  $('board').setAttribute('aria-label', cur ? `Línea del motor, paso ${L.paso} de ${L.jugadas.length}: ${cur.san}.` : `Posición después de ${m.san}.`);
  $('current-move').textContent = cur ? cur.numerada : m.san;
  $('move-subtitle').textContent = `Cómo sigue según Stockfish · ${L.paso} de ${L.jugadas.length}`;
  $('side-to-move').textContent = 'Línea del motor';
  $('prev').disabled = L.paso === 0; $('next').disabled = L.paso === L.jugadas.length;
  $('board-mode-hint').hidden = true;
}
