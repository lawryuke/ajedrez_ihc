'use strict';
// Tablero: dibuja una posición (FEN), las flechas y deja mover piezas con dos clics (DirectGPT:
// el tablero es el objeto con el que se habla, en vez de escribir notación).
(function(){
const GLIFO = {k:'♚', q:'♛', r:'♜', b:'♝', n:'♞', p:'♟'};
const NOMBRE = {k:'rey', q:'dama', r:'torre', b:'alfil', n:'caballo', p:'peón'};
// Cada flecha tiene color Y trazo propios (Johnson 4.4: no depender solo del color).
const FLECHA = {
  jugada:    {color: '#1d4ed8', trazo: '',        texto: 'Jugada de la partida'},
  mejor:     {color: '#15803d', trazo: '',        texto: 'Mejor jugada'},
  amenaza:   {color: '#ea580c', trazo: '.32 .2',  texto: 'Lo que podía hacer el rival'},
  real:      {color: '#475569', trazo: '.01 .16', ancho: .1,        texto: 'Lo que jugó el rival'},
  podias:    {color: '#15803d', trazo: '.32 .2',  texto: 'Lo que podías hacer tú'},
  jugaste:   {color: '#475569', trazo: '.01 .16', ancho: .1,        texto: 'Lo que jugaste tú'},
  tuya:      {color: '#7c3aed', trazo: '',        texto: 'Tu idea'},
  respuesta: {color: '#ea580c', trazo: '.32 .2', texto: 'Respuesta del rival'}
};

function mapa(fen){
  const m = {};
  fen.split(' ')[0].split('/').forEach((fila, i) => {
    let c = 0;
    for(const ch of fila){
      if(/\d/.test(ch)) c += +ch;
      else { m['abcdefgh'[c] + (8 - i)] = {tipo: ch.toLowerCase(), color: ch === ch.toLowerCase() ? 'b' : 'w'}; c++; }
    }
  });
  return m;
}

function crear(raiz, alClic){
  raiz.innerHTML = `<div class="tablero" role="grid" aria-label="Tablero de ajedrez"></div>`;
  const tab = raiz.firstElementChild;
  let orient = 'w';
  tab.addEventListener('click', e => { const b = e.target.closest('[data-sq]'); if(b) alClic(b.dataset.sq, e.detail === 0); });
  // Tras redibujar, devuelve el foco a una casilla (uso con teclado).
  const enfocar = sq => { const b = tab.querySelector(`[data-sq="${sq}"]`); if(b) b.focus(); };

  function centro(sq){
    let x = sq.charCodeAt(0) - 97, y = 8 - +sq[1];
    if(orient === 'b'){ x = 7 - x; y = 7 - y; }
    return [x + .5, y + .5];
  }
  function flechaSVG(f, i){
    const est = FLECHA[f.tipo] || FLECHA.jugada;
    const [x1, y1] = centro(f.from), [x2, y2] = centro(f.to);
    const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy) || 1;
    const ux = dx / d, uy = dy / d;
    const sx = x1 + ux * .22, sy = y1 + uy * .22, ex = x2 - ux * .36, ey = y2 - uy * .36;
    const ancho = f.fina ? .1 : est.ancho || .15;
    return `<g opacity="${f.tenue ? .45 : .88}">
      <line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="${est.color}" stroke-width="${ancho}" stroke-linecap="round" ${est.trazo ? `stroke-dasharray="${est.trazo}"` : ''}/>
      <polygon points="${x2 - ux * .08},${y2 - uy * .08} ${ex - uy * .24},${ey + ux * .24} ${ex + uy * .24},${ey - ux * .24}" fill="${est.color}"/>
    </g>`;
  }

  // estado: {fen, orient, flechas:[{from,to,tipo}], ultima:{from,to}, sel, destinos:[], interactivo, jaque}
  function dibujar(est){
    orient = est.orient || 'w';
    const m = mapa(est.fen);
    const filas = orient === 'w' ? [8,7,6,5,4,3,2,1] : [1,2,3,4,5,6,7,8];
    const cols = orient === 'w' ? 'abcdefgh' : 'hgfedcba';
    const destinos = new Set(est.destinos || []);
    let html = '';
    filas.forEach((r, fi) => {
      [...cols].forEach((c, ci) => {
        const sq = c + r, p = m[sq];
        const clara = (c.charCodeAt(0) - 97 + r) % 2 === 1;
        const cls = ['casilla', clara ? 'clara' : 'oscura'];
        if(est.ultima && (est.ultima.from === sq || est.ultima.to === sq)) cls.push('ultima');
        if(est.sel === sq) cls.push('sel');
        if(destinos.has(sq)) cls.push(p ? 'destino captura' : 'destino');
        if(est.jaque && p && p.tipo === 'k' && p.color === est.jaque) cls.push('jaque');
        if(est.interactivo) cls.push('activa');
        const etiqueta = sq + (p ? ', ' + NOMBRE[p.tipo] + (p.color === 'w' ? ' blanc' : ' negr') + (p.tipo === 'q' || p.tipo === 'r' ? 'a' : 'o') : ', vacía');
        // Con teclado solo se recorren las casillas útiles: tus piezas que pueden mover o los destinos elegibles.
        const enfocable = est.interactivo && (est.sel ? destinos.has(sq) || est.sel === sq : p && p.color === est.turno);
        html += `<button type="button" class="${cls.join(' ')}" data-sq="${sq}" aria-label="${etiqueta}${destinos.has(sq) ? ', destino posible' : ''}" tabindex="${enfocable ? 0 : -1}">`
          + (ci === 0 ? `<span class="coord fila">${r}</span>` : '')
          + (fi === 7 ? `<span class="coord col">${c}</span>` : '')
          + (p ? `<span class="pieza ${p.color}" aria-hidden="true">${GLIFO[p.tipo]}&#xFE0E;</span>` : '')
          + `</button>`;
      });
    });
    const flechas = (est.flechas || []).filter(f => f && f.from && f.to);
    html += `<svg class="flechas" viewBox="0 0 8 8" aria-hidden="true">${flechas.map(flechaSVG).join('')}</svg>`;
    tab.innerHTML = html;
    tab.classList.toggle('interactivo', !!est.interactivo);
  }
  return {dibujar, enfocar};
}

// Leyenda: solo las flechas que están en pantalla, con su trazo.
function leyenda(tipos){
  return [...new Set(tipos)].filter(t => FLECHA[t]).map(t => {
    const f = FLECHA[t];
    return `<span class="ley"><svg viewBox="0 0 28 8" aria-hidden="true"><line x1="1" y1="4" x2="21" y2="4" stroke="${f.color}" stroke-width="2.6" stroke-linecap="round" ${f.trazo ? `stroke-dasharray="${f.trazo.split(' ').map(x => x * 18).join(' ')}"` : ''}/><polygon points="27,4 20,0.5 20,7.5" fill="${f.color}"/></svg>${f.texto}</span>`;
  }).join('');
}

window.IAJ = window.IAJ || {};
window.IAJ.tablero = {crear, leyenda, mapa, FLECHA};
})();
