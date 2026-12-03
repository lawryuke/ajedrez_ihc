'use strict';
// Comparar: las jugadas candidatas de una posición y las respuestas del rival a cada una, según Stockfish.
(function(){
const {partida} = window.IAJ;
const PROF_CANDIDATAS = 12, PROF_RESPUESTAS = 10, N_CANDIDATAS = 4, N_RESPUESTAS = 2;
const formato = cp => (cp > 0 ? '+' : '') + (cp / 100).toFixed(1);

function jugar(fen, uci){
  const t = new Chess(fen);
  const m = t.move({from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q'});
  return m ? {m, fen: t.fen()} : null;
}

// Para la jugada `indice` de la partida: las mejores alternativas (sin contar la jugada hecha)
// y, para cada una, las dos mejores respuestas del rival.
async function candidatasPara(indice){
  const motor = window.IAJ.motor();
  const j = partida.jugadas[indice];
  const n = Math.floor(indice / 2) + 1;
  const pre = j.color === 'w' ? n + '. ' : n + '... ';
  const preRival = j.color === 'w' ? n + '... ' : (n + 1) + '. ';
  const mejores = await motor.evaluarVarias(j.fenAntes, PROF_CANDIDATAS, N_CANDIDATAS + 1);
  const lista = [];
  for(const c of mejores){
    if(!c.mejor || c.mejor.slice(0, 4) === j.from + j.to || lista.length >= N_CANDIDATAS) continue;
    const a = jugar(j.fenAntes, c.mejor);
    if(!a) continue;
    const resp = await motor.evaluarVarias(a.fen, PROF_RESPUESTAS, N_RESPUESTAS);
    lista.push({
      key: 'c' + (lista.length + 1), base: indice - 1,
      san: pre + partida.enEspanol(a.m.san), from: a.m.from, to: a.m.to, fen: a.fen, eval: c.cp, texto: formato(c.cp),
      replies: resp.map((r, k) => {
        const b = r.mejor && jugar(a.fen, r.mejor);
        return b ? {id: 'R' + (k + 1), san: preRival + partida.enEspanol(b.m.san), from: b.m.from, to: b.m.to, fen: b.fen, eval: r.cp, texto: formato(r.cp)} : null;
      }).filter(Boolean)
    });
  }
  return lista;
}

async function cargar(indice, opciones){
  const abrir = !!(opciones && opciones.abrir);
  const clave = 'iaj-candidatas-v2-' + partida.id + '-' + indice;
  try{
    const g = JSON.parse(localStorage.getItem(clave) || 'null');
    if(g && g.length){ window.IAJ.app.cargarCandidatas(g, abrir); return; }
  }catch(e){}
  window.IAJ.app.estado('Buscando candidatas y respuestas del rival con Stockfish…');
  const lista = await candidatasPara(indice);
  try{ localStorage.setItem(clave, JSON.stringify(lista)); }catch(e){}
  window.IAJ.app.cargarCandidatas(lista, abrir);
}
window.IAJ.comparar = {candidatasPara, cargar, formato};
})();
