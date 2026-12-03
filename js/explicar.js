'use strict';
// Explicar: arma la explicación de un error propio con los datos del motor.
// Sigue la línea que Stockfish espera después del error y cuenta qué material se pierde o si hay mate.
(function(){
const {partida} = window.IAJ;
const VALOR = {p:1, n:3, b:3, r:5, q:9};
const NOMBRE = {p:['un peón','dos peones','peones'], n:['un caballo','dos caballos','caballos'], b:['un alfil','dos alfiles','alfiles'], r:['una torre','dos torres','torres'], q:['la dama','dos damas','damas']};
const nombre = (t, n) => n === 1 ? NOMBRE[t][0] : n === 2 ? NOMBRE[t][1] : n + ' ' + NOMBRE[t][2];
const lista = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1];

function contar(fen){
  const c = {w:{p:0,n:0,b:0,r:0,q:0}, b:{p:0,n:0,b:0,r:0,q:0}};
  for(const ch of fen.split(' ')[0]){ const t = ch.toLowerCase(); if(VALOR[t] !== undefined) c[ch === t ? 'b' : 'w'][t]++; }
  return c;
}
const valor = m => Object.keys(VALOR).reduce((s, t) => s + VALOR[t] * m[t], 0);

// Reproduce la línea del motor (en UCI) desde una posición: jugadas en español y posición final.
function seguir(fen, pv, max){
  const t = new Chess(fen), jugadas = [];
  for(const uci of (pv || [])){
    const fenAntes = t.fen(), [, turno, , , , num] = fenAntes.split(' ');
    const m = t.move({from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q'});
    if(!m) break;
    jugadas.push({san: (turno === 'w' ? num + '. ' : (jugadas.length ? '' : num + '... ')) + partida.enEspanol(m.san), from: m.from, to: m.to, captura: m.captured || '', fen: t.fen(),
      numerada: (turno === 'w' ? num + '. ' : num + '... ') + partida.enEspanol(m.san)});
    // Se corta tras unas jugadas, pero no a mitad de un cambio de piezas.
    if(jugadas.length >= max && !m.captured) break;
    if(jugadas.length >= max + 4) break;
  }
  return {jugadas, fen: t.fen(), mate: t.in_checkmate()};
}

// Datos de un error (una fila de analisis.js). Se guardan para no recalcular en cada dibujo.
const memo = new Map();
function error(fila){
  const j = partida.jugadas[fila.index];
  if(!j || !fila.pv) return null;
  const clave = fila.index + ':' + fila.pv.join(' ');
  if(memo.has(clave)) return memo.get(clave);
  const yo = j.color, rival = yo === 'w' ? 'b' : 'w';
  const linea = seguir(j.fenDespues, fila.pv, 4);
  // El material se cuenta desde antes de tu jugada: así entra lo que capturaste con ella.
  const antes = contar(j.fenAntes), despues = contar(linea.fen);
  const pierdo = [], gano = [];
  for(const t of ['q', 'r', 'b', 'n', 'p']){
    let a = antes[yo][t] - despues[yo][t], b = antes[rival][t] - despues[rival][t];
    const igual = Math.min(Math.max(a, 0), Math.max(b, 0)); a -= igual; b -= igual; // lo que se cambia no cuenta
    if(a > 0) pierdo.push(nombre(t, a));
    if(b > 0) gano.push(nombre(t, b));
  }
  const neto = (valor(despues[yo]) - valor(despues[rival])) - (valor(antes[yo]) - valor(antes[rival]));
  const siguiente = partida.jugadas[fila.index + 1];
  const respuesta = linea.jugadas[0] || null;
  const ex = {
    jugada: j.etiqueta, mejor: fila.best, linea: linea.jugadas, pierdo, gano, neto,
    mate: fila.mate !== null && fila.mate !== undefined && (yo === 'w' ? fila.mate < 0 : fila.mate > 0) ? Math.abs(fila.mate) : null,
    respuesta, jugoRival: siguiente ? siguiente.etiqueta : null,
    rivalAcerto: !!(siguiente && respuesta && siguiente.from === respuesta.from && siguiente.to === respuesta.to)
  };
  ex.frase = quePaso(ex, fila.propio);
  memo.set(clave, ex);
  return ex;
}

// «¿Qué pasó?» en una frase: la pieza que queda expuesta, el material que se pierde o el mate.
const PIEZA = {p:['peón', 'o'], n:['caballo', 'o'], b:['alfil', 'o'], r:['torre', 'a'], q:['dama', 'a'], k:['rey', 'o']};
function quePaso(ex, propio){
  const linea = ex.linea.map(x => x.san).join(' '), r = ex.respuesta;
  const tu = propio ? 'Tu' : 'Su', pierdes = propio ? 'Pierdes' : 'Pierde', permites = propio ? 'Permites' : 'Permite';
  if(ex.mate) return `${permites} mate en ${ex.mate}: ${linea}.`;
  if(r && r.captura && ex.neto <= -1){ const [n, g] = PIEZA[r.captura]; return `${tu} ${n} queda expuest${g}: ${r.san} ${g === 'a' ? 'la' : 'lo'} captura.`; }
  if(ex.neto <= -1) return `${pierdes} ${lista(ex.pierdo)}${ex.gano.length ? ' a cambio de ' + lista(ex.gano) : ''}: ${linea}.`;
  return `No ${propio ? 'pierdes' : 'pierde'} material, pero la posición empeora. El rival seguiría con ${linea}.`;
}

// Frase corta con lo que se pierde (para la explicación).
function problema(ex){
  const linea = ex.linea.map(x => x.san).join(' ');
  if(ex.mate) return `deja al rival un mate en ${ex.mate}: ${linea}`;
  if(ex.neto <= -1) return `con ${linea} pierdes ${lista(ex.pierdo)}${ex.gano.length ? ' a cambio de ' + lista(ex.gano) : ''}`;
  return `no pierdes material enseguida, pero tu posición empeora; el rival seguiría con ${linea}`;
}

window.IAJ.explicar = {error, problema, seguir};
})();
