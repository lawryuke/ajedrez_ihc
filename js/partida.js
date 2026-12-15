'use strict';
// Partida: lee el PGN con chess.js y deja cada jugada con su notación en español,
// sus casillas y la posición (FEN) antes y después.
// Si el usuario importó una partida (importar.js), se usa esa; si no, la partida de ejemplo.
(function(){
const EJEMPLO = {
  pgn: '[White "Tú"]\n[Black "Rival"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. c3 d5 5. exd5 Nxd5 6. O-O Be6 7. Bxd5 Bxd5 8. Qb3 Qd7 9. Qxb7 Rb8 *',
  color: 'w', fuente: 'Lichess', url: ''
};
const CLAVE = 'iaj-partida';
// En una prueba con usuarios (?rastreo, ver rastreo.js) todos revisan la misma partida: la de ejemplo.
// La partida importada no se borra; vuelve a salir al abrir la app sin ese parámetro.
const MEDICION = new URLSearchParams(location.search).has('rastreo');
// Con ?rastreo&propia las pruebas usan la partida importada (la que la persona acaba de jugar), no la de ejemplo.
const PROPIA = MEDICION && new URLSearchParams(location.search).has('propia');

// Notación en español: R rey, D dama, T torre, A alfil, C caballo.
const PIEZA = {K:'R', Q:'D', R:'T', B:'A', N:'C'};
const enEspanol = san => san.replace(/[KQRBN]/g, c => PIEZA[c]);

// En pantalla no se usa notación. En frases: «dama a h4»; en listas: la pieza dibujada y la casilla («♛ h4»).
// `m` es una jugada de chess.js. La casilla de salida solo se dice si hace falta para saber qué pieza fue.
const NOMBRE = {p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey'};
const FIGURA = {p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚'};
function enPalabras(m){
  if(/^O-O/.test(m.san)) return m.san.startsWith('O-O-O') ? 'enroque largo' : 'enroque corto';
  const dudosa = m.piece === 'p' ? !!m.captured : /^[KQRBN][a-h1-8]{1,2}x?[a-h][1-8]/.test(m.san);
  return NOMBRE[m.piece] + (dudosa ? ' de ' + m.from : '') + ' a ' + m.to + (m.promotion ? ' y corona ' + NOMBRE[m.promotion] : '');
}
const enFigura = m => FIGURA[m.piece] + '\uFE0E ' + (/^O-O/.test(m.san) ? 'enroque' : m.to);

// Lee un PGN de ajedrez estándar. Devuelve las jugadas y las cabeceras, o lanza un error que se puede mostrar.
function leerPGN(pgn){
  const juego = new Chess();
  const texto = String(pgn || '').replace(/\r\n?/g, '\n').trim();
  if(!texto || !juego.load_pgn(texto)) throw new Error('No se pudo leer el PGN. Revisa que esté completo.');
  const cab = juego.header();
  if(cab.SetUp === '1' || cab.FEN) throw new Error('Solo se pueden analizar partidas que empiezan desde la posición inicial.');
  if(cab.Variant && !/^(standard|estándar)$/i.test(cab.Variant)) throw new Error('Solo se pueden analizar partidas de ajedrez estándar (variante: ' + cab.Variant + ').');
  const historial = juego.history({verbose:true});
  if(historial.length < 2) throw new Error('La partida tiene muy pocas jugadas para analizarla.');
  const tablero = new Chess();
  const jugadas = historial.map((h, i) => {
    const antes = tablero.fen();
    tablero.move(h.san);
    const n = Math.floor(i / 2) + 1, blancas = i % 2 === 0;
    return {
      indice: i, color: blancas ? 'w' : 'b',
      san: h.san, sanEs: enEspanol(h.san),
      etiqueta: enPalabras(h), corta: enFigura(h), numero: n,
      from: h.from, to: h.to, fenAntes: antes, fenDespues: tablero.fen()
    };
  });
  return {jugadas, cabeceras: cab, pgn: texto};
}

// Convierte una jugada del motor (ej. "b3e6") a notación en español desde una posición.
function uciAEspanol(fen, uci){
  if(!uci || uci === '(none)') return null;
  const t = new Chess(fen);
  const j = t.move({from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q'});
  return j ? enEspanol(j.san) : null;
}

// Huella corta del texto: identifica la partida en la caché del análisis.
function huella(texto){
  let h = 2166136261;
  for(let i = 0; i < texto.length; i++){ h ^= texto.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

function cargar(){
  let guardada = null;
  if(!MEDICION || PROPIA) try{ guardada = JSON.parse(localStorage.getItem(CLAVE) || 'null'); }catch(e){}
  if(guardada && guardada.pgn){
    try{ return {...guardada, ...leerPGN(guardada.pgn), ejemplo: false}; }
    catch(e){ console.warn('La partida importada no se pudo leer; se usa la de ejemplo.', e); }
  }
  return {...EJEMPLO, ...leerPGN(EJEMPLO.pgn), ejemplo: true};
}

const p = cargar();
const cab = p.cabeceras;
const fecha = (cab.UTCDate || cab.Date || '').replace(/\?/g, '').replace(/\.+$/, '');
window.IAJ = window.IAJ || {};
window.IAJ.partida = {
  pgn: p.pgn, jugadas: p.jugadas, color: p.color === 'b' ? 'b' : 'w', ejemplo: p.ejemplo, medicion: MEDICION, propia: PROPIA,
  fuente: p.fuente || 'PGN', url: p.url || '',
  blancas: cab.White || 'Blancas', negras: cab.Black || 'Negras',
  resultado: cab.Result && cab.Result !== '*' ? cab.Result : '', fecha,
  id: huella(p.pgn + '|' + p.color),
  leerPGN, uciAEspanol, enEspanol, enPalabras, enFigura, CLAVE
};
})();
