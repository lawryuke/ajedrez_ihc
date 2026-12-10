'use strict';
// Comparar: las jugadas candidatas de una posición y la respuesta del rival a cada una, según Stockfish.
// También evalúa una posición cualquiera (para las ideas que el jugador prueba en el tablero).
(function(){
const {partida} = window.IAJ;
const PROF_CANDIDATAS = 12, PROF_RESPUESTAS = 10, PROF_IDEA = 12, N_CANDIDATAS = 3, N_RESPUESTAS = 1;

function jugar(fen, uci){
  const t = new Chess(fen);
  const m = t.move({from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q'});
  return m ? {m, fen: t.fen()} : null;
}
const prefijo = fen => { const [, turno, , , , num] = fen.split(' '); return turno === 'w' ? num + '. ' : num + '... '; };

// Para la jugada `indice` de la partida: las mejores alternativas (sin contar la jugada hecha)
// y, para cada una, la mejor respuesta del rival.
async function candidatasPara(indice){
  const motor = window.IAJ.motor();
  const j = partida.jugadas[indice];
  const mejores = await motor.evaluarVarias(j.fenAntes, PROF_CANDIDATAS, N_CANDIDATAS + 1);
  const lista = [];
  for(const c of mejores){
    if(!c.mejor || c.mejor.slice(0, 4) === j.from + j.to || lista.length >= N_CANDIDATAS) continue;
    const a = jugar(j.fenAntes, c.mejor);
    if(!a) continue;
    const r = c.pv[1] ? jugar(a.fen, c.pv[1]) : null;
    lista.push({
      uci: c.mejor, san: prefijo(j.fenAntes) + partida.enEspanol(a.m.san), from: a.m.from, to: a.m.to, fen: a.fen,
      ev: {cp: c.cp, mate: c.mate}, pv: c.pv,
      respuesta: r ? {san: prefijo(a.fen) + partida.enEspanol(r.m.san), from: r.m.from, to: r.m.to, fen: r.fen} : null
    });
  }
  return lista;
}

const enCurso = new Map();
function cargar(indice){
  const clave = 'iaj-candidatas-v3-' + partida.id + '-' + indice;
  try{
    const g = JSON.parse(localStorage.getItem(clave) || 'null');
    if(g && g.length) return Promise.resolve(g);
  }catch(e){}
  if(enCurso.has(clave)) return enCurso.get(clave);
  const p = candidatasPara(indice).then(lista => {
    try{ localStorage.setItem(clave, JSON.stringify(lista)); }catch(e){}
    enCurso.delete(clave);
    return lista;
  });
  enCurso.set(clave, p);
  return p;
}

// Evalúa una posición: evaluación desde blancas y la mejor jugada siguiente (con su línea).
const ideas = new Map();
function evaluarPosicion(fen){
  if(ideas.has(fen)) return ideas.get(fen);
  const t = new Chess(fen);
  if(t.game_over()){
    // Jaque mate: pierde el que tiene el turno. Se guarda como una ventaja enorme para el otro lado.
    const fin = Promise.resolve(t.in_checkmate()
      ? {cp: t.turn() === 'w' ? -10000 : 10000, mate: null, mejor: '', pv: [], fin: 'mate', ganador: t.turn() === 'w' ? 'b' : 'w'}
      : {cp: 0, mate: null, mejor: '', pv: [], fin: 'tablas'});
    ideas.set(fen, fin);
    return fin;
  }
  const p = window.IAJ.motor().evaluarVarias(fen, PROF_IDEA, 1).then(r => r[0] || {cp: 0, mate: null, mejor: '', pv: []});
  ideas.set(fen, p);
  return p;
}

window.IAJ.comparar = {candidatasPara, cargar, evaluarPosicion, jugar, prefijo};
})();
