'use strict';
// Mirada: calcula a qué punto de la pantalla miras a partir de la cámara.
// De WebGazer solo se usa la cámara y la detección de la cara. Su cálculo de la mirada no servía aquí: aprende de cada
// movimiento del ratón, guarda 50 clics (los de las tareas borran la calibración) y ajusta 120 valores casi sin freno.
// Este modelo solo aprende de la calibración y se elige solo: prueba varias combinaciones y se queda con la que
// mejor acierta en puntos que no usó para aprender.
(function(){
const ANCHO = 20, ALTO = 10;               // recorte de cada ojo, en píxeles
const OJOS = [[33, 133, 159, 145, 473], [362, 263, 386, 374, 468]];   // esquinas, párpados y centro del iris en la malla de la cara
const MAX_POR_PUNTO = 10;
const M = {cuadros: 0, muestras: [], modelo: null, rasgos: null, apertura: 0, recientes: [], salida: null};

// ---------- Rasgos de un cuadro de video ----------
const lienzos = {};
function recorte(fuente, cx, cy, ancho, giro, ANCHO = 20, ALTO = 10){
  let lienzo = lienzos[ANCHO];
  if(!lienzo){ lienzo = lienzos[ANCHO] = document.createElement('canvas'); lienzo.width = ANCHO; lienzo.height = ALTO; }
  const c = lienzo.getContext('2d', {willReadFrequently: true}), k = ANCHO / ancho;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, ANCHO, ALTO);
  c.translate(ANCHO / 2, ALTO / 2); c.scale(k, k); c.rotate(-giro); c.translate(-cx, -cy);
  const r = ancho;   // solo se dibuja la zona del ojo, no todo el cuadro
  const x = Math.max(0, cx - r), y = Math.max(0, cy - r), w = Math.min(fuente.width, cx + r) - x, h = Math.min(fuente.height, cy + r) - y;
  if(w < 2 || h < 2) return null;
  c.drawImage(fuente, x, y, w, h, x, y, w, h);
  const d = c.getImageData(0, 0, ANCHO, ALTO).data, g = new Float64Array(ANCHO * ALTO);
  for(let i = 0; i < g.length; i++) g[i] = .3 * d[4 * i] + .59 * d[4 * i + 1] + .11 * d[4 * i + 2];
  return g;
}
// Brillo y contraste iguales para todos los recortes, y centro de la zona más oscura (el iris).
function normalizar(g){
  const n = g.length; let m = 0, s = 0;
  for(const v of g) m += v; m /= n;
  for(const v of g) s += (v - m) ** 2; s = Math.sqrt(s / n) || 1;
  const p = Array.from(g, v => (v - m) / s);
  let w = 0, x = 0, y = 0;
  p.forEach((v, i) => { const o = Math.max(0, -v - .3) ** 2; w += o; x += o * (i % ANCHO); y += o * Math.floor(i / ANCHO); });
  return {p, x: w ? x / w / ANCHO - .5 : 0, y: w ? y / w / ALTO - .5 : 0};
}
function rasgosDe(malla, fuente){
  const P = i => malla[i], med = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const cen = OJOS.map(([a, b]) => med(P(a), P(b)));
  const dx = cen[1][0] - cen[0][0], dy = cen[1][1] - cen[0][1], d = Math.hypot(dx, dy), giro = Math.atan2(dy, dx);
  if(!(d > 10)) return null;
  const cos = Math.cos(giro), sen = Math.sin(giro), medio = med(cen[0], cen[1]);
  const local = (p, o) => { const x = p[0] - o[0], y = p[1] - o[1]; return [(x * cos + y * sen) / d, (-x * sen + y * cos) / d]; };
  if(!malla[473]) return null;
  const ojos = [], iris = [], parches = []; let apertura = 0;
  for(let k = 0; k < 2; k++){
    const [a, b, arr, aba, ir] = OJOS[k].map(P), largo = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const g = recorte(fuente, cen[k][0], cen[k][1], largo * 1.35, giro);
    if(!g) return null;
    const n = normalizar(g), sup = local(arr, cen[k])[1], inf = local(aba, cen[k])[1];
    parches.push(...n.p); ojos.push(n.x, n.y, sup, inf);
    const c = local(ir, cen[k]), q = d / largo;   // medido en anchos de ojo
    iris.push(c[0] * q, c[1] * q, sup * q, inf * q);
    apertura += (inf - sup) / 2;
  }
  // La postura va sin la posición en el cuadro: si la persona se acomoda después de calibrar, esa posición descuadra todo.
  const nariz = local(P(1), medio), menton = local(P(152), medio), z = i => (P(i)[2] || 0) / d;
  const cabeza = [nariz[0], nariz[1], menton[0], menton[1], giro, z(33) - z(263), z(1) - z(152)];
  return {parches, ojos, iris, cabeza, apertura};
}

// ---------- Modelo: regresión con freno (ridge) sobre bloques de rasgos ----------
const RECETAS = [['iris'], ['iris2'], ['iris', 'cabeza'], ['iris2', 'cabeza'], ['iris', 'parches'], ['iris2', 'parches'], ['iris2', 'parches', 'cabeza'], ['parches', 'ojos2']];
const FRENOS = [.001, .005, .02, .1, .4];
const BLOQUES = ['parches', 'ojos', 'iris', 'cabeza'];
const mediana = l => { const o = [...l].sort((a, b) => a - b); return o.length ? o[o.length >> 1] : 0; };

// Cada bloque se centra y se escala; los parches comparten escala para no inflar los píxeles que casi no cambian.
function escalas(m){
  const e = {};
  for(const b of BLOQUES){
    const n = m[0][b].length, c = new Array(n).fill(0), s = new Array(n).fill(0);
    for(const x of m) for(let i = 0; i < n; i++) c[i] += x[b][i] / m.length;
    for(const x of m) for(let i = 0; i < n; i++) s[i] += (x[b][i] - c[i]) ** 2 / m.length;
    const media = Math.sqrt(s.reduce((a, v) => a + v, 0) / n) || 1;
    e[b] = {c, f: s.map(v => 1 / ((b === 'parches' ? media : Math.sqrt(v) + 1e-6) * Math.sqrt(n)))};
  }
  return e;
}
const aplicar = (x, e) => Object.fromEntries(BLOQUES.map(b => [b, Float64Array.from(x[b], (v, i) => {
  const z = (v - e[b].c[i]) * e[b].f[i], tope = 2 / Math.sqrt(x[b].length);
  return b === 'cabeza' ? Math.max(-tope, Math.min(tope, z)) : z;   // una postura que no se vio al calibrar no cuenta más que las que sí
})]));
const punto = (a, b) => { let s = 0; for(let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const nucleos = (a, b) => { const o = punto(a.ojos, b.ojos), i = punto(a.iris, b.iris); return {parches: punto(a.parches, b.parches), ojos2: o + .5 * o * o, iris: i, iris2: i + .5 * i * i, cabeza: punto(a.cabeza, b.cabeza)}; };
const combinar = (n, receta) => { let s = 0; for(const r of receta) s += n[r]; return s; };

// Resuelve (K + freno·I)·A = Y por Cholesky. Devuelve null si no se puede.
function resolver(K, idx, freno, Y){
  const n = idx.length, L = new Float64Array(n * n);
  for(let i = 0; i < n; i++) for(let j = 0; j <= i; j++){
    let s = K[idx[i]][idx[j]] + (i === j ? freno * n : 0);
    for(let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
    if(i === j){ if(s <= 0) return null; L[i * n + i] = Math.sqrt(s); } else L[i * n + j] = s / L[j * n + j];
  }
  return Y.map(y => {
    const a = new Float64Array(n);
    for(let i = 0; i < n; i++){ let s = y[i]; for(let k = 0; k < i; k++) s -= L[i * n + k] * a[k]; a[i] = s / L[i * n + i]; }
    for(let i = n - 1; i >= 0; i--){ let s = a[i]; for(let k = i + 1; k < n; k++) s -= L[k * n + i] * a[k]; a[i] = s / L[i * n + i]; }
    return a;
  });
}
const media = l => l.reduce((a, v) => a + v, 0) / l.length;
function ajustar(K, idx, freno, m){
  const bx = media(idx.map(i => m[i].x)), by = media(idx.map(i => m[i].y));
  const a = resolver(K, idx, freno, [idx.map(i => m[i].x - bx), idx.map(i => m[i].y - by)]);
  return a && {ax: a[0], ay: a[1], bx, by};
}
// Elige receta y freno para cada eje por separado: deja fuera un punto, aprende con los demás y mide cuánto falla en ese.
function buscar(m, puntos){
  const e = escalas(m), t = m.map(s => aplicar(s, e)), N = t.map(a => t.map(b => nucleos(a, b)));
  const mejor = {x: null, y: null};
  for(const receta of RECETAS){
    const K = N.map(f => Float64Array.from(f, n => combinar(n, receta)));
    for(const freno of FRENOS){
      const error = {x: 0, y: 0}; let ok = true;
      for(const p of puntos){
        const idx = [], fuera = [];
        m.forEach((s, i) => (s.punto === p ? fuera : idx).push(i));
        const a = ajustar(K, idx, freno, m);
        if(!a){ ok = false; break; }
        for(const i of fuera){
          let x = a.bx, y = a.by; idx.forEach((j, k) => { x += K[i][j] * a.ax[k]; y += K[i][j] * a.ay[k]; });
          error.x += Math.abs(x - m[i].x) / fuera.length / puntos.length; error.y += Math.abs(y - m[i].y) / fuera.length / puntos.length;
        }
      }
      if(ok) for(const eje of ['x', 'y']) if(!mejor[eje] || error[eje] < mejor[eje].error) mejor[eje] = {receta, freno, error: error[eje], K};
    }
  }
  if(!mejor.x) return null;
  const todo = m.map((s, i) => i), ax = ajustar(mejor.x.K, todo, mejor.x.freno, m), ay = ajustar(mejor.y.K, todo, mejor.y.freno, m);
  if(!ax || !ay) return null;
  const de = q => ({receta: q.receta, freno: q.freno, error: Math.round(q.error)});
  return {ax: ax.ax, ay: ay.ay, bx: ax.bx, by: ay.by, e, t, x: de(mejor.x), y: de(mejor.y), error: Math.round(Math.hypot(mejor.x.error, mejor.y.error)), muestras: m.length};
}
// Los ejemplos de una calibración anterior (`antes`) solo se suman si ayudan a acertar en los puntos de la última.
function entrenar(todas){
  const nuevas = todas.filter(s => !s.antes), normal = mediana(nuevas.map(s => s.apertura));
  const elegir = (lista, max) => {
    const por = new Map();
    for(const s of lista) if(s.apertura > normal * .5) (por.get(s.punto) || por.set(s.punto, []).get(s.punto)).push(s);   // sin parpadeos
    const m = [];
    for(const l of por.values()){ const n = Math.min(l.length, max); for(let i = 0; i < n; i++) m.push(l[Math.floor(i * l.length / n)]); }
    return m;
  };
  const m = elegir(nuevas, MAX_POR_PUNTO), puntos = [...new Set(m.map(s => s.punto))];
  if(puntos.length < 5) return null;
  const viejas = elegir(todas.filter(s => s.antes), 4);
  const solo = buscar(m, puntos), juntas = viejas.length ? buscar([...m, ...viejas], puntos) : null;
  const mejor = juntas && (!solo || juntas.error < solo.error) ? juntas : solo;
  return mejor && {...mejor, apertura: normal};
}
function predecir(mo, r){
  const q = aplicar(r, mo.e); let x = mo.bx, y = mo.by;
  mo.t.forEach((t, i) => { const n = nucleos(q, t); x += combinar(n, mo.x.receta) * mo.ax[i]; y += combinar(n, mo.y.receta) * mo.ay[i]; });
  return {x, y};
}

// ---------- Uso ----------
// WebGazer lo llama en cada cuadro. Devuelve la mirada suavizada, o null si no hay cara, modelo u ojos abiertos.
function cuadro(ojos){
  M.rasgos = null;
  if(!ojos) return null;
  const malla = webgazer.getTracker().getPositions(), fuente = webgazer.getVideoElementCanvas();
  const r = malla && fuente && fuente.width ? rasgosDe(malla, fuente) : null;
  if(!r) return null;
  const t = performance.now();
  M.rasgos = r;
  M.cuadros++;
  if(M.tomando){
    M.muestras.push({...r, ...M.tomando, t});
    if(M.diagnostico) M.diagnostico.push(detalle(malla, fuente, t));
  }
  if(!M.modelo || r.apertura < M.modelo.apertura * .45) return null;
  const p = predecir(M.modelo, r);
  M.recientes = [...M.recientes.filter(q => t - q.t < 400), {...p, t}].slice(-6);
  return {x: mediana(M.recientes.map(q => q.x)), y: mediana(M.recientes.map(q => q.y))};
}
// Solo en la prueba de cámara: recorte más grande de cada ojo y puntos de la cara, para revisar qué falla.
function detalle(malla, fuente, t){
  const ojos = OJOS.map(([a, b]) => {
    const p = malla[a], q = malla[b], g = recorte(fuente, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.hypot(p[0] - q[0], p[1] - q[1]) * 1.6, 0, 80, 48);
    return g ? btoa(String.fromCharCode(...g)) : '';
  });
  return {...M.tomando, t: Math.round(t), ojos, malla: malla.map(p => p.map(v => +v.toFixed(1)))};
}
function Modulo(){}
Modulo.prototype = {init(){}, addData(){}, setData(){}, getData(){ return []; }, predict: cuadro, name: 'iaj'};

window.IAJ = window.IAJ || {};
window.IAJ.mirada = {
  // Guarda el detalle de cada ejemplo hasta que se borre la calibración.
  diagnosticar(){ M.diagnostico = []; M.cuadros = 0; M.desde = performance.now(); },
  diagnostico: () => ({fps: M.cuadros / (performance.now() - M.desde) * 1000, video: (v => v && [v.width, v.height])(webgazer.getVideoElementCanvas()),
    modelo: M.modelo && {x: M.modelo.x, y: M.modelo.y, error: M.modelo.error, muestras: M.modelo.muestras}, muestras: M.diagnostico}),
  Modulo, entrenar, predecir, normalizar,
  // Desde aquí, cada cuadro se guarda como ejemplo de que se mira (x, y).
  tomar(x, y, punto){ M.tomando = {x, y, punto}; },
  soltar(){ M.tomando = null; },
  cuantas: punto => M.muestras.filter(s => s.punto === punto).length,
  descartar(punto){ M.muestras = M.muestras.filter(s => s.punto !== punto); },
  // El detector de la cara también ubica el iris, pero WebGazer lo trae apagado.
  usarIris(){
    const t = webgazer.getTracker();
    t.getEyePatches = async video => {
      const caras = await (await t.model).estimateFaces({input: video, returnTensors: false, flipHorizontal: false, predictIrises: true});
      if(!caras.length){ t.positionsArray = null; return false; }
      const p = t.positionsArray = caras[0].scaledMesh;
      const caja = ([a, b, c, d]) => { const x = Math.min(p[a][0], p[b][0]), y = p[c][1]; return {imagex: x, imagey: y, width: Math.abs(p[a][0] - p[b][0]), height: p[d][1] - y}; };
      return {left: caja(OJOS[0]), right: caja(OJOS[1])};
    };
  },
  // Vuelve a calibrar a la misma persona sin perder lo anterior.
  otraVez(){ const n = (M.vuelta = (M.vuelta || 0) + 1); M.muestras = M.muestras.filter(s => !s.antes).map(s => ({...s, antes: true, punto: n + '-' + s.punto})); M.modelo = null; M.recientes = []; M.tomando = null; },
  borrar(){ M.muestras = []; M.modelo = null; M.recientes = []; M.tomando = null; },
  aprender(){ M.modelo = entrenar(M.muestras) || M.modelo; M.recientes = []; return M.modelo; },
  hayCara: () => !!M.rasgos
};
})();
