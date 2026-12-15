'use strict';
// Motor: Stockfish (WebAssembly) en un Web Worker. Las evaluaciones se hacen de a una, en cola.
// Necesita abrirse desde un servidor local (http://); con file:// el navegador bloquea el worker.
(function(){
const SILENCIO = 15000;   // ms sin ninguna línea del motor para darlo por colgado
class Motor{
  constructor(url){
    this.url = url;
    this.cola = Promise.resolve();
    this.arrancar();
  }
  arrancar(){
    if(this.worker) this.worker.terminate();
    this.oyentes = [];
    this.worker = new Worker(this.url);
    this.worker.onmessage = e => { const linea = String(e.data); this.oyentes.slice().forEach(f => f(linea)); };
    this.listo = this.enviar('uci', 'uciok').then(() => this.enviar('isready', 'readyok'));
    this.listo.catch(() => {});
  }
  // Envía un comando y espera la línea que empieza con `hasta`. Falla si el motor se queda callado.
  enviar(cmd, hasta){
    return new Promise((res, rej) => {
      let reloj;
      const fin = () => { clearTimeout(reloj); this.oyentes = this.oyentes.filter(x => x !== f); };
      const esperar = () => { clearTimeout(reloj); reloj = setTimeout(() => { fin(); rej(new Error('El motor dejó de responder.')); }, SILENCIO); };
      const f = l => { if(l.startsWith(hasta)){ fin(); res(l); } else esperar(); };
      this.oyentes.push(f);
      esperar();
      this.worker.postMessage(cmd);
    });
  }
  // Pone una tarea en la cola. Si el motor se cuelga, lo reinicia y la repite una vez.
  encolar(tarea){
    const p = this.cola.then(() => tarea().catch(e => { console.warn(e.message, 'Se reinicia.'); this.arrancar(); return tarea(); }));
    this.cola = p.catch(() => {});
    return p;
  }
  // Evalúa una posición. Devuelve la evaluación en centipeones desde el lado de las blancas.
  evaluar(fen, profundidad){
    const f0 = Motor.sinJugadas(fen);
    if(f0) return Promise.resolve(f0);
    return this.encolar(async () => {
      await this.listo;
      let ultima = null;
      const f = l => { if(l.startsWith('info') && l.includes(' score ')) ultima = l; };
      this.oyentes.push(f);
      this.worker.postMessage('position fen ' + fen);
      const fin = await this.enviar('go depth ' + profundidad, 'bestmove');
      this.oyentes = this.oyentes.filter(x => x !== f);
      return Motor.leer(ultima, fin, fen);
    });
  }
  // Las n mejores jugadas de una posición (MultiPV), cada una con su evaluación y continuación.
  evaluarVarias(fen, profundidad, n){
    if(Motor.sinJugadas(fen)) return Promise.resolve([]);
    return this.encolar(async () => {
      await this.listo;
      const lineas = {};
      const f = l => { if(l.startsWith('info') && l.includes(' multipv ') && l.includes(' pv ')) lineas[+l.match(/ multipv (\d+)/)[1]] = l; };
      this.oyentes.push(f);
      this.worker.postMessage('setoption name MultiPV value ' + n);
      this.worker.postMessage('position fen ' + fen);
      await this.enviar('go depth ' + profundidad, 'bestmove');
      this.oyentes = this.oyentes.filter(x => x !== f);
      this.worker.postMessage('setoption name MultiPV value 1');
      return Object.keys(lineas).map(Number).sort((a, b) => a - b)
        .map(k => Motor.leer(lineas[k], 'bestmove ' + lineas[k].split(' pv ')[1].trim().split(/\s+/)[0], fen));
    });
  }
  // Jaque mate o rey ahogado: Stockfish no contesta en una posición sin jugadas y el análisis se quedaba colgado.
  // Pasa al final de muchas partidas contra la máquina. El resultado es el mismo que daría el motor.
  static sinJugadas(fen){
    if(typeof Chess !== 'function') return null;
    const c = new Chess(fen);
    if(c.moves().length) return null;
    return Motor.leer(c.in_check() ? 'info depth 0 score mate 0' : 'info depth 0 score cp 0', 'bestmove', fen);
  }
  static leer(info, fin, fen){
    const mueveBlancas = fen.split(' ')[1] === 'w';
    let cp = 0, mate = null;
    const mc = info && info.match(/ score (cp|mate) (-?\d+)/);
    if(mc){
      if(mc[1] === 'cp') cp = +mc[2];
      else { mate = +mc[2]; cp = (mate > 0 ? 1 : -1) * (10000 - Math.abs(mate) * 10); }
    }
    if(!mueveBlancas){ cp = -cp; if(mate !== null) mate = -mate; }
    const mejor = (fin.split(' ')[1] || '').trim();
    const pv = info && info.includes(' pv ') ? info.split(' pv ')[1].trim().split(/\s+/) : [];
    return {cp, mate, mejor, pv};
  }
}
window.IAJ = window.IAJ || {};
window.IAJ.Motor = Motor;
// Un solo motor para toda la página.
let unico = null;
window.IAJ.motor = () => unico || (unico = new Motor('static/motor/stockfish.wasm.js'));
})();
