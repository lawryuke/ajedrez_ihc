'use strict';
// Análisis: evalúa cada posición de la partida con Stockfish y marca las jugadas que perdieron ventaja.
(function(){
const PROFUNDIDAD = 12;
// Se mide cuánto baja la probabilidad de ganar (0–100), como en Lichess: así no se exagera
// cuando la partida ya está muy desbalanceada.
const ganar = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp)))) - 1);
const UMBRAL = [{min:30, tipo:'Error grave', grado:'danger'}, {min:20, tipo:'Error', grado:'danger'}, {min:10, tipo:'Imprecisión', grado:'warning'}];
const {partida, Motor, app} = window.IAJ;
const jugadas = partida.jugadas;
const clave = 'iaj-analisis-v1-d' + PROFUNDIDAD + '-' + partida.pgn.length + '-' + jugadas.length;

const peones = cp => (cp / 100).toFixed(1).replace('-0.0', '0.0');

function filasDeErrores(evals){
  const filas = [];
  jugadas.forEach((j, i) => {
    const antes = evals[i], despues = evals[i + 1];
    if(!antes || !despues) return;
    const perdida = j.color === 'w' ? antes.cp - despues.cp : despues.cp - antes.cp;
    const caida = j.color === 'w' ? ganar(antes.cp) - ganar(despues.cp) : ganar(despues.cp) - ganar(antes.cp);
    const u = UMBRAL.find(x => caida >= x.min);
    if(!u) return;
    const mejor = partida.uciAEspanol(j.fenAntes, antes.mejor);
    if(!mejor || mejor === j.sanEs) return;
    const n = Math.floor(i / 2) + 1;
    filas.push({
      index: i, no: j.color === 'w' ? String(n) : n + '...', propio: j.color === 'w',
      kind: u.tipo, grade: u.grado,
      best: (j.color === 'w' ? n + '. ' : n + '... ') + mejor,
      bestFrom: antes.mejor.slice(0, 2), bestTo: antes.mejor.slice(2, 4),
      error: `La evaluación pasa de ${peones(antes.cp)} a ${peones(despues.cp)}: pierde ${peones(perdida)} peones de ventaja.`,
      explanation: `Stockfish (profundidad ${PROFUNDIDAD}) prefería ${mejor}.`
    });
  });
  return filas;
}

async function analizar(){
  try{
    const guardado = JSON.parse(localStorage.getItem(clave) || 'null');
    if(guardado && guardado.length === jugadas.length + 1){
      app.actualizarErrores(filasDeErrores(guardado), 'Análisis de Stockfish cargado (profundidad ' + PROFUNDIDAD + ').');
      return;
    }
  }catch(e){ /* sin almacenamiento: se recalcula */ }

  let motor;
  try{ motor = window.IAJ.motor(); }
  catch(e){ app.estado('No se pudo iniciar el motor. Abre esta página desde un servidor local.'); return; }

  const fens = [jugadas[0].fenAntes, ...jugadas.map(j => j.fenDespues)];
  const evals = [];
  for(let k = 0; k < fens.length; k++){
    app.estado(`Analizando la partida con Stockfish… ${k} de ${fens.length - 1} jugadas`);
    evals.push(await motor.evaluar(fens[k], PROFUNDIDAD));
    if(k % 6 === 0) app.actualizarErrores(filasDeErrores(evals), `Analizando la partida con Stockfish… ${k} de ${fens.length - 1} jugadas`);
  }
  try{ localStorage.setItem(clave, JSON.stringify(evals)); }catch(e){}
  app.actualizarErrores(filasDeErrores(evals), 'Análisis de Stockfish listo (profundidad ' + PROFUNDIDAD + ').');
}
window.IAJ.analisis = {analizar, filasDeErrores};
// Después de los errores, las candidatas de la jugada 12 (12. h3) con las respuestas del rival.
analizar().then(() => window.IAJ.comparar && window.IAJ.comparar.cargar(22))
  .catch(e => { console.error(e); window.IAJ.app.estado('El motor no pudo terminar el análisis.'); });
})();
