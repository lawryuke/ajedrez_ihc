'use strict';
// Partida: lee el PGN con chess.js y deja cada jugada con su notación en español,
// sus casillas y la posición (FEN) antes y después.
(function(){
const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3 d6 6. O-O O-O 7. Re1 a6 8. Bb3 Ba7 9. Nbd2 Be6 10. Nf1 h6 11. Ng3 Re8 12. h3 d5 13. exd5 Nxd5 14. Bxd5 Bxd5 15. Qb3 Qd7 16. Qxb7 Rab8 17. Qxa6 Rb6 18. Qc4 Na5 19. Qa4 Rxb2 20. Bxb2 Qxa4 21. Rf1 Qxa2 22. Rxa2 Nc6';

// Notación en español: R rey, D dama, T torre, A alfil, C caballo.
const PIEZA = {K:'R', Q:'D', R:'T', B:'A', N:'C'};
const enEspanol = san => san.replace(/[KQRBN]/g, c => PIEZA[c]);

function leer(pgn){
  const juego = new Chess();
  if(!juego.load_pgn(pgn)) throw new Error('El PGN de la partida no es válido.');
  const historial = juego.history({verbose:true});
  const tablero = new Chess();
  return historial.map((h, i) => {
    const antes = tablero.fen();
    tablero.move(h.san);
    const n = Math.floor(i / 2) + 1, blancas = i % 2 === 0;
    return {
      indice: i, color: blancas ? 'w' : 'b',
      san: h.san, sanEs: enEspanol(h.san),
      etiqueta: (blancas ? n + '. ' : n + '... ') + enEspanol(h.san),
      from: h.from, to: h.to, fenAntes: antes, fenDespues: tablero.fen()
    };
  });
}

// Convierte una jugada del motor (ej. "b3e6") a notación en español desde una posición.
function uciAEspanol(fen, uci){
  if(!uci || uci === '(none)') return null;
  const t = new Chess(fen);
  const j = t.move({from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q'});
  return j ? enEspanol(j.san) : null;
}

window.IAJ = window.IAJ || {};
window.IAJ.partida = {pgn: PGN, jugadas: leer(PGN), uciAEspanol, enEspanol};
})();
