'use strict';
// Explicar: convierte los datos del motor en frases y conceptos que un jugador aficionado entiende.
// Todo sale de cálculos sobre el tablero (chess.js) y de Stockfish: no hay texto inventado.
//  - veredicto(): la evaluación en palabras («Pareja», «Perdiendo»…), siempre desde tu lado.
//  - conceptos de una jugada: qué ataca, qué piezas deja en peligro, si desarrolla o da jaque.
//  - error(): qué pasó después de una jugada, qué hizo el rival en la partida y qué podía hacer.
(function(){
const {partida} = window.IAJ;
const VALOR = {p:1, n:3, b:3, r:5, q:9, k:100};
const PIEZA = {p:'peón', n:'caballo', b:'alfil', r:'torre', q:'dama', k:'rey'};
const FEM = {r:true, q:true};
const NOMBRE = {p:['un peón','dos peones','peones'], n:['un caballo','dos caballos','caballos'], b:['un alfil','dos alfiles','alfiles'], r:['una torre','dos torres','torres'], q:['la dama','dos damas','damas']};
const cuantos = (t, n) => n === 1 ? NOMBRE[t][0] : n === 2 ? NOMBRE[t][1] : n + ' ' + NOMBRE[t][2];
const lista = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1];
const el = t => (FEM[t] ? 'la ' : 'el ') + PIEZA[t];          // «la dama», «el alfil»
const tuPieza = (t, sq) => 'tu ' + PIEZA[t] + ' de ' + sq;       // «tu dama de b3»
const suPieza = (t, sq) => (FEM[t] ? 'la ' : 'el ') + PIEZA[t] + ' de ' + sq;

// ---------- Evaluación en palabras ----------
// cp y mate vienen desde blancas; `yo` es el color del jugador.
const ESCALA = [
  {min: 300,  txt: 'Ganando',          cls: 'gana'},
  {min: 150,  txt: 'Clara ventaja',     cls: 'ventaja'},
  {min: 50,   txt: 'Ligera ventaja',    cls: 'mejor'},
  {min: -50,  txt: 'Pareja',            cls: 'pareja'},
  {min: -150, txt: 'Ligera desventaja', cls: 'peor'},
  {min: -300, txt: 'Clara desventaja',  cls: 'desventaja'},
  {min: -1e9, txt: 'Perdiendo',         cls: 'pierde'}
];
function veredicto(ev, yo){
  if(!ev) return {txt: '…', cls: 'nada', num: ''};
  if(ev.fin === 'mate') return ev.ganador === yo ? {txt: 'Jaque mate: ganas', cls: 'gana', num: '#'} : {txt: 'Jaque mate: pierdes', cls: 'pierde', num: '#'};
  if(ev.fin === 'tablas') return {txt: 'Tablas', cls: 'pareja', num: '='};
  const s = yo === 'w' ? 1 : -1;
  if(ev.mate !== null && ev.mate !== undefined){
    const m = ev.mate * s;
    if(m === 0) return {txt: 'Jaque mate', cls: 'pierde', num: '#'};
    return m > 0 ? {txt: 'Mate a favor en ' + m, cls: 'gana', num: '#' + m} : {txt: 'Te dan mate en ' + (-m), cls: 'pierde', num: '#-' + (-m)};
  }
  const cp = ev.cp * s;
  const e = ESCALA.find(x => cp >= x.min);
  return {txt: e.txt, cls: e.cls, num: (cp > 0 ? '+' : '') + (cp / 100).toFixed(1), cp};
}
// La evaluación dentro de una frase: «vas perdiendo», «la partida estaba pareja».
const FRASES = {
  gana: ['vas ganando', 'ibas ganando'], ventaja: ['tienes clara ventaja', 'tenías clara ventaja'], mejor: ['tienes ligera ventaja', 'tenías ligera ventaja'],
  pareja: ['la partida está pareja', 'la partida estaba pareja'], peor: ['tienes ligera desventaja', 'tenías ligera desventaja'],
  desventaja: ['tienes clara desventaja', 'tenías clara desventaja'], pierde: ['vas perdiendo', 'ibas perdiendo']
};
function frase(ev, yo, pasado){
  const v = veredicto(ev, yo);
  if(v.cp === undefined){   // mate o tablas: el propio texto ya lo dice
    if(ev && ev.fin === 'tablas') return pasado ? 'eran tablas' : 'son tablas';
    if(ev && ev.fin === 'mate') return ev.ganador === yo ? (pasado ? 'ganabas por jaque mate' : 'ganas por jaque mate') : (pasado ? 'perdías por jaque mate' : 'pierdes por jaque mate');
    const n = v.txt.match(/\d+/);
    if(n) return v.cls === 'gana' ? `${pasado ? 'tenías' : 'tienes'} jaque mate en ${n[0]}` : `el rival ${pasado ? 'tenía' : 'tiene'} jaque mate en ${n[0]}`;
    return (FRASES[v.cls] || ['', ''])[pasado ? 1 : 0];
  }
  return FRASES[v.cls][pasado ? 1 : 0];
}
// Valor para comparar dos evaluaciones desde tu lado (los mates pesan más que cualquier ventaja).
const puntos = (ev, yo) => !ev ? 0 : (ev.mate !== null && ev.mate !== undefined ? (ev.mate * (yo === 'w' ? 1 : -1) > 0 ? 1e5 - Math.abs(ev.mate) : -1e5 + Math.abs(ev.mate)) : ev.cp * (yo === 'w' ? 1 : -1));

// ---------- Tablero ----------
function conTurno(fen, color){ const p = fen.split(' '); p[1] = color; p[3] = '-'; return p.join(' '); }
function juego(fen){ const t = new Chess(); return t.load(fen) ? t : null; }
const CASILLAS = [];
for(const f of 'abcdefgh') for(let r = 1; r <= 8; r++) CASILLAS.push(f + r);

// Piezas de `color` que pueden capturar en `sq` (la casilla debe tener una pieza del otro color).
function atacantes(fen, sq, color){
  const t = juego(conTurno(fen, color));
  if(!t) return [];
  return t.moves({verbose: true}).filter(m => m.to === sq && m.captured).map(m => ({sq: m.from, tipo: m.piece}));
}
// Piezas propias que defienden la pieza de `sq`: se cambia su color y se mira quién podría «capturarla».
function defensores(fen, sq){
  const t = juego(fen);
  const p = t && t.get(sq);
  if(!p || p.type === 'k') return [];
  t.remove(sq); t.put({type: p.type, color: p.color === 'w' ? 'b' : 'w'}, sq);
  const res = atacantes(t.fen(), sq, p.color);
  // El rey defiende las casillas vecinas aunque chess.js no le deje capturar en una casilla atacada:
  // si el rival captura ahí, su pieza deja de atacarla y el rey recaptura.
  if(!res.some(x => x.tipo === 'k')){
    const rey = CASILLAS.find(c => { const q = t.get(c); return q && q.type === 'k' && q.color === p.color; });
    if(rey && Math.abs(rey.charCodeAt(0) - sq.charCodeAt(0)) <= 1 && Math.abs(+rey[1] - +sq[1]) <= 1) res.push({sq: rey, tipo: 'k'});
  }
  return res;
}
// Piezas enemigas que ataca la pieza de `sq`.
function ataques(fen, sq){
  const t = juego(fen);
  const p = t && t.get(sq);
  if(!p) return [];
  const u = juego(conTurno(fen, p.color));
  if(!u) return [];
  return u.moves({square: sq, verbose: true}).filter(m => m.captured).map(m => ({sq: m.to, tipo: m.captured}));
}
// Casillas a las que puede ir la pieza de `sq` (movilidad).
function movilidad(fen, sq){
  const t = juego(fen);
  const p = t && t.get(sq);
  if(!p) return 0;
  const u = juego(conTurno(fen, p.color));
  return u ? u.moves({square: sq}).length : 0;
}
// Piezas de `color` en peligro: atacadas y sin defensa, o atacadas por una pieza de menos valor.
function enPeligro(fen, color){
  const t = juego(fen);
  if(!t) return [];
  const enemigo = color === 'w' ? 'b' : 'w', res = [];
  for(const sq of CASILLAS){
    const p = t.get(sq);
    if(!p || p.color !== color || p.type === 'k') continue;
    const atk = atacantes(fen, sq, enemigo);
    if(!atk.length) continue;
    const menor = atk.reduce((a, b) => VALOR[a.tipo] <= VALOR[b.tipo] ? a : b);
    const def = defensores(fen, sq);
    if(!def.length) res.push({sq, tipo: p.type, por: menor, motivo: 'sin defensa'});
    else if(VALOR[menor.tipo] < VALOR[p.type]) res.push({sq, tipo: p.type, por: menor, motivo: 'menor valor'});
  }
  return res.sort((a, b) => VALOR[b.tipo] - VALOR[a.tipo]);
}
function material(fen){
  const c = {w: {p:0,n:0,b:0,r:0,q:0}, b: {p:0,n:0,b:0,r:0,q:0}};
  for(const ch of fen.split(' ')[0]){ const t = ch.toLowerCase(); if(c.w[t] !== undefined) c[ch === t ? 'b' : 'w'][t]++; }
  return c;
}
const valor = m => Object.keys(m).reduce((s, t) => s + VALOR[t] * m[t], 0);
// Balance de material desde el lado de `color` (positivo: tienes más).
const balance = (fen, color) => { const m = material(fen); return valor(m[color]) - valor(m[color === 'w' ? 'b' : 'w']); };

// Conceptos de una jugada hecha por `color` desde `fenAntes` (RGA+: la jugada y el porqué en palabras).
function conceptos(fenAntes, uci){
  const t = juego(fenAntes);
  if(!t) return null;
  const m = t.move({from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q'});
  if(!m) return null;
  const fen = t.fen(), yo = m.color, rival = yo === 'w' ? 'b' : 'w';
  // Si la pieza capturó algo de igual o más valor, que la puedan recapturar es un cambio, no un descuido.
  const cambio = m.captured && VALOR[m.captured] >= VALOR[m.piece] ? {tuya: m.piece, suya: m.captured} : null;
  const antes = enPeligro(fenAntes, yo), despues = enPeligro(fen, yo).filter(x => !(cambio && x.sq === m.to));
  const clave = x => x.sq + x.tipo;
  const ataca = m.piece === 'k' ? [] : ataques(fen, m.to).filter(a => a.tipo !== 'k');
  const filaInicial = yo === 'w' ? '1' : '8';
  return {
    m, fen,
    jaque: t.in_check(), mate: t.in_checkmate(),
    captura: m.captured || null, cambio,
    ataca,
    peligro: despues,
    nuevos: despues.filter(x => !antes.some(y => clave(y) === clave(x))),
    resueltos: antes.filter(x => !despues.some(y => y.tipo === x.tipo && (y.sq === x.sq || (x.sq === m.from && y.sq === m.to)))),
    sinResolver: antes.filter(x => despues.some(y => clave(y) === clave(x))),
    desarrolla: (m.piece === 'n' || m.piece === 'b') && m.from[1] === filaInicial,
    enroque: m.flags.includes('k') || m.flags.includes('q'),
    movilidad: m.piece === 'p' || m.piece === 'k' ? null : {antes: movilidad(conTurno(fenAntes, yo), m.from), despues: movilidad(fen, m.to)},
    rival
  };
}

// Frases cortas (máximo 3) con el porqué de una jugada.
function motivos(c, {propio = true} = {}){
  if(!c) return [];
  const out = [];
  const de = propio ? tuPieza : suPieza;
  if(c.mate) out.push({tipo: 'bien', txt: 'Da jaque mate.'});
  const grave = c.nuevos[0] || c.sinResolver[0];
  if(grave){
    const por = el(grave.por.tipo) + ' de ' + grave.por.sq;
    const txt = grave.motivo === 'sin defensa'
      ? `${cap(de(grave.tipo, grave.sq))} queda atacad${FEM[grave.tipo] ? 'a' : 'o'} por ${por} y nadie ${FEM[grave.tipo] ? 'la' : 'lo'} defiende.`
      : `${cap(de(grave.tipo, grave.sq))} queda atacad${FEM[grave.tipo] ? 'a' : 'o'} por ${por}, una pieza de menos valor.`;
    out.push({tipo: 'mal', txt: c.sinResolver.includes(grave) ? txt.replace('queda', 'seguía') + ' La amenaza ya estaba y no se resolvió.' : txt});
  }
  if(c.resueltos.length) out.push({tipo: 'bien', txt: `Pone a salvo ${lista(c.resueltos.map(x => el(x.tipo)))}, que ${c.resueltos.length > 1 ? 'estaban' : 'estaba'} en peligro.`});
  if(c.cambio && c.cambio.tuya === c.cambio.suya) out.push({tipo: 'neutro', txt: `Cambia ${propio ? 'tu' : 'su'} ${PIEZA[c.cambio.tuya]} por ${propio ? 'su' : 'tu'} ${PIEZA[c.cambio.suya]}.`});
  else if(c.cambio) out.push({tipo: 'neutro', txt: `Captura ${el(c.captura)}, que vale más que ${propio ? 'tu' : 'su'} ${PIEZA[c.cambio.tuya]}.`});
  else if(c.captura) out.push({tipo: 'neutro', txt: `Captura ${el(c.captura)}.`});
  if(!c.mate && c.jaque) out.push({tipo: 'neutro', txt: 'Da jaque.'});
  if(c.ataca.length) out.push({tipo: 'neutro', txt: `Ataca ${lista(c.ataca.map(a => el(a.tipo) + ' de ' + a.sq))}.`});
  if(c.desarrolla) out.push({tipo: 'bien', txt: `Desarrolla ${el(c.m.piece)}: sale de su casilla inicial.`});
  if(c.enroque) out.push({tipo: 'bien', txt: 'Enroca: el rey queda más protegido.'});
  if(!grave && !c.peligro.length && out.length < 3) out.push({tipo: 'bien', txt: 'No deja piezas en peligro.'});
  return out.slice(0, 3);
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// Línea del motor (en UCI) desde una posición: jugadas en español y posición final.
function seguir(fen, pv, max){
  const t = juego(fen), jugadas = [];
  if(!t) return {jugadas, fen, mate: false};
  for(const uci of (pv || [])){
    const fenAntes = t.fen();
    const m = t.move({from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q'});
    if(!m) break;
    jugadas.push({san: partida.enEspanol(m.san), etiqueta: partida.enPalabras(m), corta: partida.enFigura(m), pieza: m.piece,
      from: m.from, to: m.to, color: m.color, captura: m.captured || '', fen: t.fen(), fenAntes});
    // Se corta tras unas jugadas, pero no a mitad de un cambio de piezas.
    if(jugadas.length >= max && !m.captured) break;
    if(jugadas.length >= max + 4) break;
  }
  return {jugadas, fen: t.fen(), mate: t.in_checkmate()};
}

// Qué se pierde (o gana) a lo largo de una línea, desde el lado de `yo`, sin contar lo que se cambia.
function balanceLinea(fenInicio, fenFin, yo){
  const rival = yo === 'w' ? 'b' : 'w', a = material(fenInicio), d = material(fenFin);
  const pierdo = [], gano = [];
  for(const t of ['q', 'r', 'b', 'n', 'p']){
    let x = a[yo][t] - d[yo][t], y = a[rival][t] - d[rival][t];
    const igual = Math.min(Math.max(x, 0), Math.max(y, 0)); x -= igual; y -= igual;
    if(x > 0) pierdo.push(cuantos(t, x));
    if(y > 0) gano.push(cuantos(t, y));
  }
  return {pierdo, gano, neto: (valor(d[yo]) - valor(d[rival])) - (valor(a[yo]) - valor(a[rival]))};
}

// Datos de una jugada de la partida con error (una fila de analisis.js). Se guardan para no recalcular.
const memo = new Map();
function error(fila){
  const j = partida.jugadas[fila.index];
  if(!j || !fila.pv) return null;
  const clave = fila.index + ':' + fila.pv.join(' ');
  if(memo.has(clave)) return memo.get(clave);
  const yo = j.color;
  const linea = seguir(j.fenDespues, fila.pv, 4);
  const bal = balanceLinea(j.fenAntes, linea.fen, yo);
  const siguiente = partida.jugadas[fila.index + 1] || null;
  const respuesta = linea.jugadas[0] || null;
  const mate = fila.mate !== null && fila.mate !== undefined && (yo === 'w' ? fila.mate < 0 : fila.mate > 0) ? Math.abs(fila.mate) : null;
  const ex = {
    jugada: j.etiqueta, mejor: fila.best, linea: linea.jugadas, ...bal, mate,
    respuesta, real: siguiente,
    // También acierta si captura esa misma pieza con otra de las suyas (hxg3 o fxg3: la dama se pierde igual).
    rivalAcerto: !!(siguiente && respuesta && siguiente.to === respuesta.to && (siguiente.from === respuesta.from || (respuesta.captura && bal.neto <= -1))),
    conceptos: conceptos(j.fenAntes, j.from + j.to + (j.san.includes('=') ? j.san.split('=')[1][0].toLowerCase() : ''))
  };
  // Si lo que se captura es justo la pieza en peligro, el motivo se dice en la misma frase y no se repite aparte.
  const peligro = ex.conceptos && (ex.conceptos.nuevos[0] || ex.conceptos.sinResolver[0]);
  if(respuesta && respuesta.captura && bal.neto <= -1 && !mate && peligro && peligro.sq === respuesta.to){
    if(peligro.motivo === 'sin defensa') ex.porque = `: nadie ${FEM[peligro.tipo] ? 'la' : 'lo'} defendía`;
    else if(peligro.por.sq === respuesta.from) ex.porque = ', una pieza de menos valor';
  }
  memo.set(clave, ex);
  return ex;
}

// «¿Qué pasó?» en una frase. `propio`: la jugada es tuya (si no, se habla del rival).
function quePaso(ex, propio){
  const r = ex.respuesta;
  if(!r) return 'La posición empeoró, pero no se encontró una continuación clara.';
  if(propio){
    if(ex.mate) return `Después de ${ex.jugada}, el rival podía darte jaque mate en ${ex.mate} empezando con ${r.etiqueta}.`;
    if(r.captura && ex.neto <= -1) return `Después de ${ex.jugada}, el rival podía capturar tu ${PIEZA[r.captura]} con ${el(r.pieza)} de ${r.from}${ex.porque || ''}.`;
    if(ex.neto <= -1) return `Después de ${ex.jugada}, el rival podía ganarte ${lista(ex.pierdo)}${ex.gano.length ? ' a cambio de ' + lista(ex.gano) : ''}, empezando con ${r.etiqueta}.`;
    return `No pierdes material enseguida, pero tu posición empeora: el rival seguiría con ${r.etiqueta}.`;
  }
  if(ex.mate) return `El rival se equivocó: tenías jaque mate en ${ex.mate} empezando con ${r.etiqueta}.`;
  if(r.captura && ex.neto <= -1) return `El rival se equivocó: podías capturar su ${PIEZA[r.captura]} con ${el(r.pieza)} de ${r.from}${ex.porque || ''}.`;
  if(ex.neto <= -1) return `El rival se equivocó: podías ganar ${lista(ex.pierdo)}${ex.gano.length ? ' a cambio de ' + lista(ex.gano) : ''}, empezando con ${r.etiqueta}.`;
  return `El rival empeoró su posición: podías aprovecharlo con ${r.etiqueta}.`;
}

// Qué pasó de verdad en la partida tras la jugada (Tarea 1.2.2), comparado con lo que se podía hacer.
function enLaPartida(ex, propio){
  if(!ex.real) return {tipo: 'neutro', txt: 'La partida terminó aquí.'};
  // Sin material ni mate en juego no hay nada que «aprovechar»: solo se dice qué se jugó.
  if(!ex.mate && ex.neto > -1 && ex.respuesta){
    if(ex.rivalAcerto) return {tipo: 'neutro', txt: propio ? `En tu partida el rival jugó ${ex.real.etiqueta}, que era lo mejor.` : `En tu partida jugaste ${ex.real.etiqueta}, que era lo mejor.`};
    return {tipo: 'neutro', txt: propio ? `En tu partida el rival jugó ${ex.real.etiqueta}; lo mejor era ${ex.respuesta.etiqueta}.` : `En tu partida jugaste ${ex.real.etiqueta}; lo mejor era ${ex.respuesta.etiqueta}.`};
  }
  if(propio){
    if(ex.rivalAcerto) return {tipo: 'mal', txt: `En tu partida el rival lo aprovechó: jugó ${ex.real.etiqueta}.`};
    return {tipo: 'suerte', txt: `En tu partida el rival no lo aprovechó: jugó ${ex.real.etiqueta}. Tuviste suerte, pero la amenaza seguía en el tablero.`};
  }
  if(ex.rivalAcerto) return {tipo: 'bien', txt: `En tu partida lo aprovechaste: jugaste ${ex.real.etiqueta}. ¡Bien visto!`};
  return {tipo: 'suerte', txt: `En tu partida jugaste ${ex.real.etiqueta} y dejaste pasar la oportunidad.`};
}

window.IAJ.explicar = {
  veredicto, puntos, conceptos, motivos, seguir, error, quePaso, enLaPartida,
  ataques, enPeligro, movilidad, balance, balanceLinea, PIEZA, el, lista, cap, frase
};
})();
