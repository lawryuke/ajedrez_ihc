'use strict';
// Importar: trae una partida terminada desde Lichess o Chess.com.
// La partida elegida se guarda en el navegador y la página se recarga para analizarla.
(function(){
const {partida} = window.IAJ;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const RITMO = {ultraBullet:'ultrabala', bullet:'bala', blitz:'blitz', rapid:'rápida', classical:'clásica', correspondence:'correspondencia', daily:'diaria'};
const MAX = 20;
let fuente = 'lichess', lista = [], elegida = null;

// ---------- Fuentes ----------
async function pedir(url, tipo){
  let r;
  try{ r = await fetch(url, {headers: {Accept: tipo}}); }
  catch(e){ throw new Error('No hay conexión con el servidor. Revisa tu internet.'); }
  if(r.status === 404) throw Object.assign(new Error('No encontrado'), {noEncontrado: true});
  if(r.status === 429) throw new Error('El servidor pide esperar un minuto antes de volver a buscar.');
  if(!r.ok) throw new Error('El servidor respondió con un error (' + r.status + ').');
  return r;
}

// Link de una partida de Lichess: lichess.org/AbCdEfGh o lichess.org/game/AbCdEfGh, con o sin /white, /black o el código del jugador.
function idLichess(texto){
  const m = String(texto).match(/lichess\.org\/(?:game\/(?:export\/)?)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(white|black))?/);
  return m ? {id: m[1], color: m[2] ? m[2][0] : null} : null;
}

async function lichessPartida({id, color}){
  let r;
  try{ r = await pedir(`https://lichess.org/game/export/${id}?clocks=false&evals=false&literate=false`, 'application/x-chess-pgn'); }
  catch(e){ if(e.noEncontrado) throw new Error('No se encontró esa partida en Lichess.'); throw e; }
  const pgn = await r.text();
  return [{pgn, fuente: 'Lichess', url: 'https://lichess.org/' + id, color, ...desdePGN(pgn)}];
}

async function lichessUsuario(usuario){
  let r;
  try{ r = await pedir(`https://lichess.org/api/games/user/${encodeURIComponent(usuario)}?max=${MAX}&pgnInJson=true&clocks=false&evals=false&finished=true`, 'application/x-ndjson'); }
  catch(e){ if(e.noEncontrado) throw new Error('No existe el usuario «' + usuario + '» en Lichess.'); throw e; }
  const u = usuario.toLowerCase();
  const nombre = j => j.user ? j.user.name : j.aiLevel ? 'Stockfish nivel ' + j.aiLevel : 'Anónimo';
  return (await r.text()).split('\n').filter(Boolean).map(l => JSON.parse(l))
    .filter(g => g.variant === 'standard' && g.pgn)
    .map(g => {
      const blancas = nombre(g.players.white), negras = nombre(g.players.black);
      return {pgn: g.pgn, fuente: 'Lichess', url: 'https://lichess.org/' + g.id, blancas, negras,
        color: blancas.toLowerCase() === u ? 'w' : negras.toLowerCase() === u ? 'b' : null,
        resultado: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½',
        fecha: new Date(g.createdAt), ritmo: RITMO[g.speed] || g.speed || ''};
    });
}

async function chesscomUsuario(usuario){
  let r;
  const u = usuario.toLowerCase();
  try{ r = await pedir(`https://api.chess.com/pub/player/${encodeURIComponent(u)}/games/archives`, 'application/json'); }
  catch(e){ if(e.noEncontrado) throw new Error('No existe el usuario «' + usuario + '» en Chess.com.'); throw e; }
  const meses = ((await r.json()).archives || []).slice().reverse();
  const juegos = [];
  for(const mes of meses.slice(0, 3)){
    const datos = await (await pedir(mes, 'application/json')).json();
    juegos.push(...(datos.games || []).filter(g => g.rules === 'chess' && g.pgn));
    if(juegos.length >= MAX) break;
  }
  return juegos.sort((a, b) => b.end_time - a.end_time).slice(0, MAX).map(g => ({
    pgn: g.pgn, fuente: 'Chess.com', url: g.url || '', blancas: g.white.username, negras: g.black.username,
    color: g.white.username.toLowerCase() === u ? 'w' : g.black.username.toLowerCase() === u ? 'b' : null,
    resultado: g.white.result === 'win' ? '1-0' : g.black.result === 'win' ? '0-1' : '½-½',
    fecha: new Date(g.end_time * 1000), ritmo: RITMO[g.time_class] || g.time_class || ''
  }));
}

// Datos básicos sacados de las cabeceras del PGN (para el link de Lichess).
function desdePGN(pgn){
  const cab = (k) => { const m = pgn.match(new RegExp('\\[' + k + ' "([^"]*)"\\]')); return m ? m[1] : ''; };
  const f = (cab('UTCDate') || cab('Date')).replace(/\?/g, '').replace(/\./g, '-').replace(/-+$/, '');
  return {blancas: cab('White') || 'Blancas', negras: cab('Black') || 'Negras',
    resultado: (cab('Result') || '').replace('1/2-1/2', '½-½').replace('*', ''),
    fecha: f && !isNaN(new Date(f)) ? new Date(f) : null, ritmo: ''};
}

// ---------- Interfaz ----------
const fechaTxt = d => d ? d.toLocaleDateString('es', {day: 'numeric', month: 'short', year: 'numeric'}) : '';
function resultadoPara(p, color){
  if(!p.resultado || p.resultado === '½-½') return p.resultado ? 'Tablas' : '';
  if(!color) return p.resultado;
  return (p.resultado === '1-0') === (color === 'w') ? 'Ganaste' : 'Perdiste';
}
function estado(t, error){ const el = $('imp-estado'); el.textContent = t || ''; el.classList.toggle('error', !!error); }

function pintarLista(){
  elegida = null;
  $('imp-resultado').innerHTML = lista.length
    ? `<p class="imp-sub">Elige la partida que quieres revisar:</p><ul class="imp-lista">${lista.map((p, i) => {
        const rival = p.color === 'w' ? p.negras : p.color === 'b' ? p.blancas : '';
        return `<li><button type="button" class="imp-partida" data-i="${i}">
          <b>${rival ? 'vs ' + esc(rival) : esc(p.blancas) + ' – ' + esc(p.negras)}</b>
          <span>${[p.color ? (p.color === 'w' ? 'con blancas' : 'con negras') : '', resultadoPara(p, p.color), p.ritmo, fechaTxt(p.fecha)].filter(Boolean).map(esc).join(' · ')}</span></button></li>`;
      }).join('')}</ul>`
    : '';
}

function pintarElegida(){
  const p = elegida;
  $('imp-resultado').innerHTML = `
    ${lista.length > 1 ? '<button type="button" class="mini" data-volver>‹ Volver a la lista</button>' : ''}
    <div class="imp-ficha">
      <div><span class="imp-pieza" aria-hidden="true">♙</span> <b>${esc(p.blancas)}</b> <small>blancas</small></div>
      <div><span class="imp-pieza" aria-hidden="true">♟</span> <b>${esc(p.negras)}</b> <small>negras</small></div>
      <small>${[p.fuente, p.resultado, p.ritmo, fechaTxt(p.fecha)].filter(Boolean).map(esc).join(' · ')}</small>
    </div>
    <fieldset class="imp-color"><legend>¿Con qué color jugaste?</legend>
      <button type="button" data-color="w" aria-pressed="${p.color === 'w'}">♙ Blancas · ${esc(p.blancas)}</button>
      <button type="button" data-color="b" aria-pressed="${p.color === 'b'}">♟ Negras · ${esc(p.negras)}</button>
    </fieldset>
    <button type="button" class="imp-principal" data-analizar ${p.color ? '' : 'disabled'}>Analizar esta partida</button>`;
}

function elegir(p){
  try{ partida.leerPGN(p.pgn); }
  catch(e){ estado(e.message, true); return; }
  estado('');
  elegida = {...p};
  pintarElegida();
}

function analizar(){
  if(!elegida || !elegida.color) return;
  try{ partida.leerPGN(elegida.pgn); }
  catch(e){ estado(e.message, true); return; }
  localStorage.setItem(partida.CLAVE, JSON.stringify({pgn: elegida.pgn, color: elegida.color, fuente: elegida.fuente, url: elegida.url || ''}));
  location.assign(location.pathname);   // sin ?rastreo: esa pantalla taparía la partida recién importada
}

async function buscar(){
  const texto = $('imp-texto').value.trim();
  lista = []; elegida = null; $('imp-resultado').innerHTML = '';
  if(!texto){ estado(fuente === 'lichess' ? 'Escribe tu usuario o pega el link de la partida.' : 'Escribe tu usuario de Chess.com.', true); return; }
  const boton = $('imp-buscar');
  boton.disabled = true;
  estado(fuente === 'lichess' ? 'Buscando en Lichess…' : 'Buscando en Chess.com…');
  try{
    const link = idLichess(texto);
    if(fuente === 'lichess' && link) lista = await lichessPartida(link);
    else if(/^https?:|\//.test(texto)) throw new Error(fuente === 'lichess' ? 'Ese link no es de una partida de Lichess.' : 'Escribe solo tu nombre de usuario de Chess.com.');
    else{
      if(!/^[\w-]{2,30}$/.test(texto)) throw new Error('Ese nombre de usuario no es válido.');
      try{ localStorage.setItem('iaj-usuario-' + fuente, texto); }catch(e){}
      lista = fuente === 'lichess' ? await lichessUsuario(texto) : await chesscomUsuario(texto);
    }
    if(!lista.length) throw new Error('No hay partidas terminadas de ajedrez estándar para mostrar.');
    estado('');
    if(lista.length === 1) elegir(lista[0]); else pintarLista();
  }catch(e){ console.error(e); estado(e.message, true); }
  finally{ boton.disabled = false; }
}

function cambiarFuente(f){
  fuente = f; lista = []; elegida = null;
  document.querySelectorAll('#importar [data-fuente]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fuente === f)));
  const campo = $('imp-texto');
  campo.placeholder = f === 'lichess' ? 'Tu usuario o el link de la partida' : 'Tu usuario de Chess.com';
  try{ campo.value = localStorage.getItem('iaj-usuario-' + f) || ''; }catch(e){ campo.value = ''; }
  $('imp-etiqueta').textContent = f === 'lichess' ? 'Usuario de Lichess o link de una partida' : 'Usuario de Chess.com';
  $('imp-resultado').innerHTML = ''; estado('');
  campo.focus();
}

function abrir(){
  const d = $('importar');
  if(!d.open) d.showModal();
  cambiarFuente(fuente);
}

// Diálogo
document.body.insertAdjacentHTML('beforeend', `
<dialog id="importar" class="imp" aria-labelledby="imp-titulo">
  <form method="dialog" class="imp-cabeza"><h2 id="imp-titulo">Importar partida</h2><button class="imp-cerrar" aria-label="Cerrar">✕</button></form>
  <p class="imp-sub">Trae una partida terminada para revisar tus errores.</p>
  <div class="imp-fuentes" role="group" aria-label="Desde dónde">
    <button type="button" data-fuente="lichess" aria-pressed="true">Lichess</button>
    <button type="button" data-fuente="chesscom" aria-pressed="false">Chess.com</button>
  </div>
  <form class="imp-busqueda" id="imp-form">
    <label for="imp-texto" id="imp-etiqueta">Usuario de Lichess o link de una partida</label>
    <div class="imp-fila"><input id="imp-texto" class="imp-campo" type="text" autocomplete="off" spellcheck="false"><button type="submit" id="imp-buscar" class="imp-principal">Buscar partidas</button></div>
  </form>
  <p id="imp-estado" class="imp-estado" role="status" aria-live="polite"></p>
  <div id="imp-resultado"></div>
  ${partida.ejemplo ? '' : '<p class="imp-pie"><button type="button" class="mini" data-ejemplo>Volver a la partida de ejemplo</button></p>'}
</dialog>`);

const d = $('importar');
d.addEventListener('click', e => {
  if(e.target === d){ d.close(); return; }
  const b = e.target.closest('button');
  if(!b) return;
  if(b.dataset.fuente) cambiarFuente(b.dataset.fuente);
  else if(b.dataset.i !== undefined) elegir(lista[+b.dataset.i]);
  else if(b.hasAttribute('data-volver')){ pintarLista(); estado(''); }
  else if(b.dataset.color){ elegida.color = b.dataset.color; pintarElegida(); }
  else if(b.hasAttribute('data-analizar')) analizar();
  else if(b.hasAttribute('data-ejemplo')){ localStorage.removeItem(partida.CLAVE); location.reload(); }
});
$('imp-form').addEventListener('submit', e => { e.preventDefault(); buscar(); });
document.addEventListener('click', e => { if(e.target.closest('[data-importar]')) abrir(); });

window.IAJ.importar = {abrir, idLichess, lichessPartida, lichessUsuario, chesscomUsuario};
})();
