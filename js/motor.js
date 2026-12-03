'use strict';
// Motor: Stockfish (WebAssembly) en un Web Worker. Las evaluaciones se hacen de a una, en cola.
// Necesita abrirse desde un servidor local (http://); con file:// el navegador bloquea el worker.
(function(){
class Motor{
  constructor(url){
    this.oyentes = [];
    this.cola = Promise.resolve();
    this.worker = new Worker(url);
    this.worker.onmessage = e => { const linea = String(e.data); this.oyentes.slice().forEach(f => f(linea)); };
    this.listo = this.enviar('uci', 'uciok').then(() => this.enviar('isready', 'readyok'));
  }
  // Envía un comando y espera la línea que empieza con `hasta`.
  enviar(cmd, hasta){
    return new Promise(res => {
      const f = l => { if(l.startsWith(hasta)){ this.oyentes = this.oyentes.filter(x => x !== f); res(l); } };
      this.oyentes.push(f);
      this.worker.postMessage(cmd);
    });
  }
  // Evalúa una posición. Devuelve la evaluación en centipeones desde el lado de las blancas.
  evaluar(fen, profundidad){
    const tarea = this.cola.then(async () => {
      await this.listo;
      let ultima = null;
      const f = l => { if(l.startsWith('info') && l.includes(' score ')) ultima = l; };
      this.oyentes.push(f);
      this.worker.postMessage('position fen ' + fen);
      const fin = await this.enviar('go depth ' + profundidad, 'bestmove');
      this.oyentes = this.oyentes.filter(x => x !== f);
      return Motor.leer(ultima, fin, fen);
    });
    this.cola = tarea.catch(() => {});
    return tarea;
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
})();
