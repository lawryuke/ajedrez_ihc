'use strict';
// Interfaz de IAjedrez. Las jugadas vienen de partida.js y los errores de analisis.js.
// Cada jugada se representa con la casilla de origen y destino: suficiente para este prototipo visual.
const moves = IAJ.partida.jugadas.map(j=>({san:j.etiqueta,from:j.from,to:j.to,fen:j.fenDespues,color:j.color}));
// EJEMPLO: la partida de ejemplo trae explicaciones escritas a mano; una partida importada solo usa el motor.
const EJEMPLO=IAJ.partida.ejemplo,MI_COLOR=IAJ.partida.color,NEGRAS=MI_COLOR==='b';
const esMia=i=>!!moves[i]&&moves[i].color===MI_COLOR;
const FILAS=NEGRAS?[1,2,3,4,5,6,7,8]:[8,7,6,5,4,3,2,1],COLUMNAS=NEGRAS?'hgfedcba':'abcdefgh'; // el tablero se ve desde tu lado
// v3 · Tarea 1: varias candidatas (1.1.2-1.1.4), cada una con lo que busca (Johnson 1.3).
const alternatives={}; // candidatas de la jugada que se compara: las calcula el motor
const MAX_CAND=5; // 12. h3 + 4 candidatas como máximo a la vez (Johnson 7.1)
let candidatasIniciales=[],compIndex=null; // compIndex: la jugada propia que se está comparando
let candidates=candidatasIniciales.slice();
// Plan 1.2: varias respuestas del rival por candidata; cada una es una variante (subrama R1, R2).
const replies={}; // respuestas del rival a cada candidata: las calcula el motor
const CONSEQ=['Pierde un peón','Pierde una torre','Pierde la reina']; // 1.2.3.1-1.2.3.3
const RIVAL_KIND=['Pieza capturada','Pieza amenazada','Amenaza previa sin resolver']; // 2.2.3.1-2.2.3.3
let OWN_ERRORS=[]; // errores propios (blancas) según el motor
let reply=null,chosen=null;const conseq={};
let analisisEstado='Preparando el motor…',mejorFlecha=null,verRival=false;
// Jugada seleccionada que el motor no marcó como error: igual se puede comparar o probar la línea.
function detalleSinError(){if(branch)return `<div class="detail-box">Selecciona una fila para ver la explicación.</div>`;
 const m=moves[currentIndex],acciones=[];
 if(errKey[currentIndex])acciones.push(`<button type="button" class="mini" data-open-error="${currentIndex}">Explicar esta jugada →</button>`);
 if(esMia(currentIndex))acciones.push(`<button type="button" class="mini" data-compare="${currentIndex}">Comparar con otra jugada →</button>`);
 if(EJEMPLO&&currentIndex===22)acciones.push(`<button type="button" class="mini" data-task="seq">Probar la línea que propone la IA →</button>`);
 return `<div class="detail-box"><b>${escapeHTML(m.san)}.</b> ${errorRows.length?'Stockfish no la marca como error.':'Esperando el análisis del motor.'}${acciones.length?`<div class="node-actions">${acciones.join('')}</div>`:''}</div>`;}
function botonRival(){const n=errorRows.filter(x=>!x.propio).length;return n?`<div class="node-actions"><button type="button" class="mini" data-ver-rival aria-pressed="${verRival}">${verRival?'Ocultar los errores del rival':'Ver también los errores del rival ('+n+')'}</button></div>`:'';}
const examined=id=>(replies[id]||[]).some(r=>conseq[id+':'+r.id]);
// v3 · Tarea 3: reproducir una secuencia y señalar cada cambio.
const SEQ={base:21,title:'Línea que propone la IA tras 11... Te8',moves:[
 {san:'12. d4',from:'d3',to:'d4'},{san:'12... exd4',from:'e5',to:'d4'},{san:'13. cxd4',from:'c3',to:'d4'},{san:'13... Ag4',from:'e6',to:'g4'},{san:'14. d5',from:'d4',to:'d5'}],
 changes:[{sq:'e5',text:'El peón negro de e5 ya no está',by:'12... exd4',expect:'centro'},{sq:'f3',text:'El caballo de f3 queda clavado frente a la dama',by:'13... Ag4',expect:'clavada'},{sq:'c6',text:'El caballo de c6 queda atacado por el peón',by:'14. d5',expect:'caballo'}]};
// Tarea 3 · 3.1.3: qué se espera que ocurra (una de las opciones no ocurre, para poder comprobarlo).
const EXPECTS=[{id:'caballo',text:'Un caballo queda atacado'},{id:'clavada',text:'Una pieza queda clavada'},{id:'centro',text:'Se cambian peones en el centro'},{id:'dama',text:'Se gana la dama del rival'}];
let seq=null;
let errorRows=[]; // los llena analisis.js con Stockfish
const adviceRows=!EJEMPLO?[]:[
 {index:22,no:'12',strength:'Rey enrocado.',threat:'...d5 disputa el centro.',weakness:'Desarrollo incompleto.',chance:'Avanzar d4.',tip:'Antes de h3, revisa las rupturas centrales.'},
 {index:34,no:'18',strength:'Dama activa.',threat:'...Ca5 ataca con tempo.',weakness:'Exposición de la dama.',chance:'Capturar en b6.',tip:'Busca primero capturas y respuestas forzadas.'},
 {index:41,no:'21...',strength:'Actividad de piezas.',threat:'22. Txa2 gana la dama.',weakness:'Dama sin escape seguro.',chance:'Retirar la dama.',tip:'Verifica piezas indefensas antes de mover.'}
];
const referenceRows=!EJEMPLO?[]:[
 {index:22,no:'12',concept:'Plan central en estructuras abiertas',resource:'Principios de apertura',url:'https://lichess.org/learn'},
 {index:34,no:'18',concept:'Capturas y cálculo de variantes',resource:'Ejercicios tácticos',url:'https://lichess.org/practice'},
 {index:41,no:'21...',concept:'Seguridad de la dama y piezas indefensas',resource:'Estudios de posiciones',url:'https://lichess.org/study'}
];
const baseStepSets={
 h3:[
  ['Observar la posición','¿Qué está ocurriendo en el tablero?','Ambos bandos han enrocado; el centro sigue en disputa.'],
  ['Identificar el problema','¿Qué cambia con 12. h3?','La jugada consume un tiempo sin aumentar el control central.'],
  ['Explorar amenazas','¿Qué puede intentar el rival?','En la línea ilustrativa, ...d5 confronta el centro.'],
  ['Comparar y decidir','¿Qué alternativa merece estudiarse?','Compara 12. d4 con 12. h3 y revisa las respuestas.']
 ],
 dc4:[
  ['Localizar piezas','¿Dónde está la dama?','La dama blanca está en a6 antes de la jugada.'],
  ['Detectar recursos','¿Hay una captura táctica?','La torre negra se encuentra en b6.'],
  ['Comparar candidatos','¿Qué opciones hay?','Compara 18. Dxb6 y 18. Dc4.'],
  ['Extraer una regla','¿Qué recordar para otra partida?','Busca capturas, jaques y amenazas antes de mover.']
 ],
 qa2:[
  ['Observar el movimiento','¿Dónde queda la dama negra?','La dama negra termina en a2.'],
  ['Reconocer amenazas','¿Qué pieza puede capturarla?','La torre blanca de a1 puede jugar 22. Txa2.'],
  ['Probar alternativas','¿Cómo evitar la pérdida?','Estudia 21... Dc6 y verifica la seguridad de la dama.'],
  ['Sintetizar el aprendizaje','¿Cuál es el principio general?','Inspecciona las piezas atacadas antes de terminar un turno.']
 ],
 generic:[
  ['Describir la posición','¿Dónde están las piezas relevantes?','Identifica material, seguridad de los reyes y actividad.'],
  ['Detectar el cambio','¿Qué modifica esta jugada?','Compara la posición antes y después del movimiento.'],
  ['Explorar respuestas','¿Qué puede hacer el rival?','Busca jaques, capturas y amenazas.'],
  ['Elegir un plan','¿Qué aprender de esta situación?','Anota una alternativa y contrasta sus consecuencias.']
 ]
};
let currentIndex=EJEMPLO?22:moves.length-1,branch=null,view='summary',expandedStep=1,queryStep=null,expandedOpening=false;
const threads=Object.create(null);
// v2 · Nodo de análisis: objetivo, plan del jugador, criterios, evidencia y resultado (proponer → revisar → corregir → conservar).
const nodeData={
 h3:{short:'12. h3',title:'12. h3 <span class="tag mine">Jugaste</span>',goals:['Entender qué cambia con 12. h3','Saber si 12. d4 era mejor','Ver qué puede responder el rival'],ask:'¿Qué buscabas con 12. h3?',planLabel:'Tu plan',said:p=>'querías '+p.charAt(0).toLowerCase()+p.slice(1),plans:['Evitar ...Cg4','Preparar g4','No lo sé'],criteria:['Control del centro'],extra:['Seguridad del rey','Desarrollo','Tiempo de juego'],evidence:'Después de 12. h3, las negras juegan 12... d5 y disputan el centro.',arrows:[['d6','d5','rival']],
  result:s=>s.plan&&s.plan!=='No lo sé'?`Tu idea (${escapeHTML(s.plan.charAt(0).toLowerCase()+s.plan.slice(1))}) explica 12. h3, pero la jugada no disputa el centro y las negras aprovechan con ...d5.`:'12. h3 dedica un tiempo a una medida preventiva; las negras aprovechan para disputar el centro con ...d5.'},
 d4:{short:'12. d4',title:'12. d4 <span class="tag alt">Rama</span>',goals:['Saber si 12. d4 era mejor que 12. h3','Entender qué cambia con 12. d4'],ask:'¿Qué quieres comparar?',planLabel:'Qué comparar',said:p=>'quieres comparar '+p.charAt(0).toLowerCase()+p.slice(1),plans:['Quién controla el centro','La seguridad del rey','No lo sé'],criteria:['Control del centro'],extra:['Seguridad del rey','Desarrollo','Tiempo de juego'],evidence:'La flecha verde es 12. d4: el peón ocupa el centro. La gris es tu 12. h3, para comparar.',arrows:[],
  result:()=>'En este ejemplo, 12. d4 ocupa más espacio central; 12. h3 previene molestias en el flanco de rey, pero no desafía el centro de inmediato.'},
 be3:{short:'12. Ae3',title:'12. Ae3 <span class="tag alt">Rama</span>',goals:['Saber si 12. Ae3 era mejor que 12. h3','Entender qué cambia con 12. Ae3'],ask:'¿Qué quieres comparar?',planLabel:'Qué comparar',said:p=>'quieres comparar '+p.charAt(0).toLowerCase()+p.slice(1),plans:['El desarrollo de las piezas','Quién controla el centro','No lo sé'],criteria:['Desarrollo'],extra:['Control del centro','Seguridad del rey','Tiempo de juego'],evidence:'El alfil va de c1 a e3 y queda frente al alfil negro de a7.',arrows:[],
  result:()=>'12. Ae3 desarrolla una pieza y se opone al alfil de a7, pero no disputa el centro tan directamente como 12. d4.'},
 a4:{short:'12. a4',title:'12. a4 <span class="tag alt">Rama</span>',goals:['Saber si 12. a4 era mejor que 12. h3','Entender qué cambia con 12. a4'],ask:'¿Qué quieres comparar?',planLabel:'Qué comparar',said:p=>'quieres comparar '+p.charAt(0).toLowerCase()+p.slice(1),plans:['El espacio en el flanco de dama','Quién controla el centro','No lo sé'],criteria:['Espacio'],extra:['Control del centro','Seguridad del rey','Tiempo de juego'],evidence:'',arrows:[],
  result:()=>'12. a4 gana espacio en el flanco de dama, pero no atiende el centro; revisa qué pasa con el alfil de b3.'},
 nh4:{short:'12. Ch4',title:'12. Ch4 <span class="tag alt">Rama</span>',goals:['Saber si 12. Ch4 era mejor que 12. h3','Entender qué cambia con 12. Ch4'],ask:'¿Qué quieres comparar?',planLabel:'Qué comparar',said:p=>'quieres comparar '+p.charAt(0).toLowerCase()+p.slice(1),plans:['La actividad del caballo','La defensa de e4','No lo sé'],criteria:['Actividad de piezas'],extra:['Control del centro','Seguridad del rey','Material'],evidence:'',arrows:[],
  result:()=>'12. Ch4 busca la casilla f5, pero el caballo deja de vigilar el centro; revisa qué pasa con e4 y con el alfil de b3.'},
 dc4:{short:'18. Dc4',title:'18. Dc4 <span class="tag mine">Jugaste</span>',goals:['Entender por qué 18. Dc4 fue un error','Saber si 18. Dxb6 era mejor'],ask:'¿Qué buscabas con 18. Dc4?',planLabel:'Tu plan',said:p=>'querías '+p.charAt(0).toLowerCase()+p.slice(1),plans:['Retirar la dama','Atacar f7','No lo sé'],criteria:['Capturas disponibles'],extra:['Seguridad de la dama','Material','Tiempo de juego'],evidence:'Después de 18. Dc4, las negras juegan 18... Ca5 y atacan la dama con tempo.',arrows:[['c6','a5','rival']],
  result:s=>s.plan&&s.plan!=='No lo sé'?`Tu idea (${escapeHTML(s.plan.charAt(0).toLowerCase()+s.plan.slice(1))}) explica 18. Dc4, pero dejaste pasar la captura 18. Dxb6 y las negras ganan tiempo con ...Ca5.`:'18. Dc4 retira la dama, pero deja pasar la captura 18. Dxb6; las negras ganan tiempo con ...Ca5.'}
};
nodeData.h3.rival='12... d5';nodeData.dc4.rival='18... Ca5';
const nodeState={};
function resetNodes(){for(const k of Object.keys(nodeData))nodeState[k]={goal:nodeData[k].goals[0],plan:null,criteria:[...nodeData[k].criteria],evidenceOpen:false,editGoal:false,addCrit:false,saved:false,dirty:false,rivalKind:null,pendingAnalysis:false};
 candidates=candidatasIniciales.slice();reply=null;chosen=null;seq=null;for(const k of Object.keys(conseq))delete conseq[k];}
resetNodes();
let secondary=null; // duda temporal abierta (padre = jugada y etapa)
let taskMode=null;
let learnReturn=null,learnStage='ready',learnSelected='',learnShowReply=false,learnMessage='Selecciona el peón de d3 y luego la casilla d4.',learnHint=false;
const $=id=>document.getElementById(id);
const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const currentMove=()=>branch?alternatives[branch]:moves[currentIndex];
const currentKey=()=>branch?'branch-'+branch:'move-'+currentIndex;
const moveThreads=(key=currentKey())=>threads[key]||(threads[key]={});
const countThreads=key=>Object.values(threads[key]||{}).reduce((sum,items)=>sum+items.length,0);
function mapFromFEN(fen){const map={};let rank=8;for(const row of fen.split(' ')[0].split('/')){let col=0;for(const c of row){if(/\d/.test(c))col+=Number(c);else map['abcdefgh'[col++]+rank]=c;}rank--;}return map;}
const initialFEN='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
function apply(map,m){const piece=map[m.from];if(!piece)return;delete map[m.from];map[m.to]=piece;if(m.san.includes('O-O')){const white=piece==='K',from=white?'h1':'h8',to=white?'f1':'f8';map[to]=map[from];delete map[from];}}
function state(){if(!branch)return mapFromFEN(moves[currentIndex].fen);
 {const a=alternatives[branch],r=selectedReply(),f=r?r.fen:a.fen;if(f)return mapFromFEN(f);}
 const map=mapFromFEN(initialFEN),last=branch?alternatives[branch].base:currentIndex;for(let i=0;i<=last;i++)apply(map,moves[i]);
 if(branch){apply(map,alternatives[branch]);const r=selectedReply();if(r)apply(map,r);}return map;}
// La posición inicial se restablece sola al cambiar de candidata o de respuesta (Johnson 7.2).
function selectedReply(){return branch&&reply&&reply.cand===branch?(replies[branch]||[]).find(x=>x.id===reply.id):null;}
function seqMap(){const map=mapFromFEN(initialFEN);for(let i=0;i<=SEQ.base;i++)apply(map,moves[i]);for(let i=0;i<seq.step;i++)apply(map,SEQ.moves[i]);return map;}
function renderSeqBoard(){const map=seqMap(),n=SEQ.moves.length,cur=seq.step?SEQ.moves[seq.step-1]:null;let html='';
 for(const r of FILAS)for(const file of COLUMNAS){const pos=file+r,p=map[pos],dark=(('abcdefgh'.indexOf(file)+r)%2===0);
  const classes=`square ${dark?'dark':'light'} ${cur&&pos===cur.from?'from':''} ${cur&&pos===cur.to?'to':''} ${seq.marked.includes(pos)?'mark':''}`;
  html+=`<div class="${classes}" title="${pos}${p?' · '+names[p]:''}">${p?`<span class="piece ${p===p.toUpperCase()?'white':'black'}" aria-hidden="true">${symbols[p]}</span>`:''}</div>`;}
 const list=cur?[[cur.from,cur.to,'seq']]:[];lastArrows=list;
 $('board').innerHTML=html+arrowsSvg(list);renderLegend();
 $('board').setAttribute('aria-label',cur?`Secuencia: movimiento ${seq.step} de ${n}, ${cur.san}, de ${cur.from} a ${cur.to}.`:'Secuencia: posición inicial tras 11... Te8.');
 $('current-move').textContent=cur?cur.san:'Posición inicial';$('move-subtitle').textContent=`Secuencia · movimiento ${seq.step} de ${n}`;
 $('side-to-move').textContent='Reproduciendo una secuencia';$('prev').disabled=seq.step===0;$('next').disabled=seq.step===n||!seq.expect;
 const hint=$('board-mode-hint');hint.hidden=false;hint.textContent=!seq.expect?'Antes de reproducir, elige a la derecha qué esperas que pase.':seq.step===n?'Fin de la secuencia: señala lo que ocurrió y comprueba si era lo esperado.':'Usa ‹ › para avanzar o retroceder movimiento a movimiento.';}
const symbols={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const names={K:'rey blanco',Q:'dama blanca',R:'torre blanca',B:'alfil blanco',N:'caballo blanco',P:'peón blanco',k:'rey negro',q:'dama negra',r:'torre negra',b:'alfil negro',n:'caballo negro',p:'peón negro'};
function lessonMap(){const map=state();if(learnStage==='d4')apply(map,{from:'d3',to:'d4',san:'12. d4'});if(learnStage==='h3')apply(map,{from:'h2',to:'h3',san:'12. h3'});if(learnShowReply&&learnStage!=='ready')apply(map,{from:'d6',to:'d5',san:'12... d5'});return map;}
function renderBoard(){
 if(seq){renderSeqBoard();return;}
 const lesson=view==='learn',m=currentMove(),map=lesson?lessonMap():state();
 const from=lesson?(learnShowReply?'d6':learnStage==='d4'?'d3':learnStage==='h3'?'h2':''):m.from;
 const to=lesson?(learnShowReply?'d5':learnStage==='d4'?'d4':learnStage==='h3'?'h3':''):m.to;
 const targets=learnStage==='ready'&&learnSelected==='$d3'?['d4']:learnStage==='ready'&&learnSelected==='$h2'?['h3']:[];
 let html='';for(const r of FILAS)for(const file of COLUMNAS){
  const pos=file+r,p=map[pos],dark=(('abcdefgh'.indexOf(file)+r)%2===0),classes=`square ${dark?'dark':'light'} ${pos===from?'from':''} ${pos===to?'to selected-square':''} ${lesson?'learn-square':''} ${learnSelected==='$'+pos?'learn-origin':''} ${targets.includes(pos)?'target-hint':''}`;
  const inner=p?`<span class="piece ${p===p.toUpperCase()?'white':'black'}" aria-hidden="true">${symbols[p]}</span>`:'';
  html+=lesson?`<button type="button" class="${classes}" data-square="${pos}" aria-label="${pos}${p?', '+names[p]:', vacía'}" title="${pos}${p?' · '+names[p]:''}">${inner}</button>`:`<div class="${classes}" title="${pos}${p?' · '+names[p]:''}">${inner}</div>`;
 }
 $('board').innerHTML=html+arrowsSvg(arrowList(lesson,m));renderLegend();
 $('board').setAttribute('aria-label',lesson?'Tablero de práctica interactivo. Selecciona una pieza y luego la casilla de destino.':`Tablero después de ${m.san}, de ${m.from} a ${m.to}. Flechas: ${lastArrows.map(a=>ARROW[a[2]].label+' de '+a[0]+' a '+a[1]).join('; ')}.`);
 $('current-move').textContent=lesson?(learnShowReply?'12... d5 (simulado)':learnStage==='ready'?'Tu turno: blancas':learnStage==='d4'?'12. d4 (prueba)':'12. h3 (prueba)'):m.san;
 $('move-subtitle').textContent=lesson?'Modo Probar · ejercicio guiado':branch?(selectedReply()?'Candidata + respuesta '+reply.id:'Candidata · la posición se restablece sola'):'Posición seleccionada';
 $('side-to-move').textContent=lesson?'Modo práctica':turnoTras()==='w'?'Turno: negras':'Turno: blancas';
 $('prev').disabled=lesson||(!branch&&currentIndex<=0);$('next').disabled=lesson||(!branch&&currentIndex>=moves.length-1);
 const hint=$('board-mode-hint');hint.hidden=!lesson;if(lesson)hint.textContent=learnStage==='ready'?'Tablero interactivo: toca d3 y después d4, o prueba h2 → h3.':learnShowReply?'Respuesta ilustrativa ...d5 sobre el tablero.':`Has probado ${learnStage==='d4'?'12. d4':'12. h3'}. Explora la respuesta o reinicia.`;
}
// v2 · Flechas: jugada de la partida (azul oscuro, continua), alternativa (verde claro, discontinua), idea del rival (gris medio, punteada), tu jugada para comparar (gris claro, fina). Brillos distintos para que se distingan en escala de grises (Johnson 4.1).
const ARROW={real:{c:'#103a8c',d:'',w:.18,label:'Jugada de la partida'},alt:{c:'#29b077',d:'.15 .09',w:.17,label:'Candidata'},rival:{c:'#55606e',d:'.04 .1',w:.15,label:'Respuesta del rival (R1, R2…)'},ghost:{c:'#8b98a7',d:'.04 .1',w:.11,label:'Tu jugada (para comparar)'},seq:{c:'#103a8c',d:'',w:.18,label:'Movimiento de la secuencia'}};
let lastArrows=[];
function sqXY(s){const x='abcdefgh'.indexOf(s[0]),y=8-Number(s[1]);return NEGRAS?[7-x+.5,7-y+.5]:[x+.5,y+.5];}
// Color de la última jugada que se ve en el tablero (para saber a quién le toca).
function turnoTras(){if(!branch)return moves[currentIndex].color;return selectedReply()?(MI_COLOR==='w'?'b':'w'):MI_COLOR;}
function arrowList(lesson,m){const list=[];
 if(lesson){if(learnStage==='d4')list.push(['d3','d4','alt']);if(learnStage==='h3')list.push(['h2','h3','real']);if(learnShowReply)list.push(['d6','d5','rival']);}
 else if(branch){const a=alternatives[branch];list.push([a.from,a.to,'alt']);const propia=moves[a.base+1];list.push([propia.from,propia.to,'ghost']);
  const sel=selectedReply(),rs=sel?[sel]:(view==='node'?replies[branch]||[]:[]);for(const r of rs)list.push([r.from,r.to,'rival',r.id]);}
 else{list.push([m.from,m.to,'real']);if(mejorFlecha&&mejorFlecha.index===currentIndex)list.push([mejorFlecha.from,mejorFlecha.to,'alt']);}
 if(!lesson&&view==='node'){const k=nodeKey(),s=k&&nodeState[k];if(s&&s.evidenceOpen)for(const a of nodeData[k].arrows)list.push(a);}
 lastArrows=list;return list;}
function arrowsSvg(list){if(!list.length)return '';let defs='',body='';
 for(const t of Object.keys(ARROW)){const a=ARROW[t],mk=a.w*2.6;defs+=`<marker id="ah-${t}" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="${mk}" markerHeight="${mk}" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${a.c}"/></marker>`;}
 for(const [f,t,k,lab] of list){const a=ARROW[k],[x1,y1]=sqXY(f),[x2,y2]=sqXY(t),dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy)||1,ux=dx/len,uy=dy/len,sh=a.w*2.6*.9;
  body+=`<line x1="${x1+ux*.18}" y1="${y1+uy*.18}" x2="${x2-ux*sh}" y2="${y2-uy*sh}" stroke="${a.c}" stroke-width="${a.w}" stroke-linecap="round" ${a.d?`stroke-dasharray="${a.d}"`:''} opacity="${k==='ghost'?.75:.92}" marker-end="url(#ah-${k})"/>`;
  // Johnson 4.4: además del color y el trazo, cada respuesta del rival lleva su etiqueta (R1, R2).
  if(lab){const mx=Math.min(7.6,Math.max(.4,(x1+x2)/2-uy*.32)),my=Math.min(7.6,Math.max(.4,(y1+y2)/2+ux*.32));body+=`<g><rect x="${mx-.27}" y="${my-.2}" width=".54" height=".4" rx=".08" fill="#55606e"/><text x="${mx}" y="${my+.12}" text-anchor="middle" font-size=".3" font-weight="800" fill="#fff" font-family="Arial,sans-serif">${lab}</text></g>`;}}
 return `<svg class="board-arrows" viewBox="0 0 8 8" aria-hidden="true"><defs>${defs}</defs>${body}</svg>`;}
function renderLegend(){const el=$('arrow-legend');if(!el)return;const types=[...new Set(lastArrows.map(a=>a[2]))];
 el.innerHTML=types.map(t=>{const a=ARROW[t];return `<span><svg viewBox="0 0 30 10"><line x1="2" y1="5" x2="23" y2="5" stroke="${a.c}" stroke-width="3" stroke-linecap="round" ${a.d?`stroke-dasharray="${a.d.split(' ').map(v=>v*18).join(' ')}"`:''}/><path d="M22,1 L29,5 L22,9 z" fill="${a.c}"/></svg>${a.label}</span>`;}).join('');}
const defaultShow=EJEMPLO?[0,1,2,3,20,21,22,23,24,34,35,41,42]:[0,1,2,3,moves.length-2,moves.length-1];
// En el árbol siempre se ven tus errores (con la jugada anterior), la jugada que comparas y la seleccionada.
function visibles(){return [...defaultShow,...errorRows.filter(x=>x.propio).flatMap(x=>[x.index-1,x.index]),...(compIndex!==null?[compIndex]:[]),currentIndex];}
function accionesError(sel){const a=[];
 if(errKey[sel.index])a.push(`<button type="button" class="mini" data-open-error="${sel.index}">Explicar este error →</button>`);
 if(sel.propio)a.push(`<button type="button" class="mini" data-compare="${sel.index}">Comparar con otra jugada →</button>`);
 if(EJEMPLO&&sel.index===22)a.push(`<button type="button" class="mini" data-task="seq">Probar la línea que propone la IA →</button>`);
 return a.length?`<div class="node-actions">${a.join('')}</div>`:'';}
// Compara cualquier jugada propia: el motor calcula las alternativas y las respuestas del rival.
function compararJugada(i){if(!esMia(i))return;
 if(compIndex===i&&candidates.length){selectMove(i,candidates[0]);view='node';render();$('results').scrollTop=0;return;}
 analisisEstado='Buscando alternativas para '+moves[i].san+' con Stockfish…';renderResult();
 IAJ.comparar.cargar(i,{abrir:true}).catch(e=>{console.error(e);analisisEstado='El motor no pudo calcular las alternativas.';renderResult();});}
function treeNode(i){const m=moves[i],selected=!branch&&currentIndex===i,bad=errorRows.find(x=>x.index===i),count=countThreads('move-'+i);return `<div class="tree-entry ${selected?'selected':''}"><button type="button" class="tree-move" data-index="${i}" ${selected?'aria-current="true"':''}><span>${escapeHTML(m.san)} ${i===compIndex?'<span class="tag mine">Jugaste</span>':''}${bad?` <span class="flag ${bad.grade==='danger'?'severe':''}" title="${bad.kind}">${bad.grade==='danger'?'✖':'⚠'}</span>`:''}</span>${count?`<span class="query-count">◌ ${count}</span>`:''}</button></div>`;}
function branchNode(id){const alt=alternatives[id],selected=branch===id,count=countThreads('branch-'+id);
 let html=`<div class="tree-entry ${selected&&!selectedReply()?'selected':''}"><button type="button" class="tree-move" data-branch="${id}" ${selected?'aria-current="true"':''}><span>${escapeHTML(alt.san)}<span class="tag alt">Rama</span>${examined(id)?'<span class="tag ok" title="Examinada">✓</span>':''}${chosen===id?'<span class="tag pick">★ Elegida</span>':''}<span class="aim">${escapeHTML(alt.aim.startsWith('Stockfish')?alt.aim:'busca: '+alt.aim)}</span></span>${count?`<span class="query-count">◌ ${count}</span>`:''}</button></div>`;
 // Johnson 2.1: las respuestas del rival quedan agrupadas debajo de su candidata.
 if(selected)html+=`<div class="reply-wrap"><div class="branch-label">Respuestas del rival</div>${(replies[id]||[]).map(r=>{const on=reply&&reply.cand===id&&reply.id===r.id,c=conseq[id+':'+r.id];return `<div class="tree-entry ${on?'selected':''}"><button type="button" class="tree-move" data-reply="${r.id}"><span><span class="rid">${r.id}</span> ${escapeHTML(r.san)}${c?` <span class="tag cq">${escapeHTML(c)}</span>`:''}</span></button></div>`;}).join('')}</div>`;
 return html;}
function candidateBlock(){const free=Object.keys(alternatives).filter(k=>!candidates.includes(k)),done=candidates.filter(examined).length;
 return `<div class="branch-wrap"><div class="branch-label">⑂ Candidatas · ${done} de ${candidates.length} examinadas</div>${candidates.map(branchNode).join('')}${
  candidates.length+1<MAX_CAND&&free.length?`<div class="tree-entry"><button type="button" class="tree-move muted" data-add-cand="${free[0]}">＋ Agregar candidata</button></div>`:`<div class="branch-note">Máximo ${MAX_CAND} jugadas a la vez (${escapeHTML(moves[compIndex].san)} y ${MAX_CAND-1} candidatas).</div>`}</div>`;}
function renderTree(){let html='';const vis=new Set(visibles());for(let i=0;i<moves.length;i++){
 // Las jugadas que no están a la vista se agrupan en un botón para mostrarlas.
 if(!expandedOpening&&!vis.has(i)){let j=i;while(j+1<moves.length&&!vis.has(j+1))j++;
  if(j>i){html+=`<div class="tree-entry"><button class="tree-move muted" type="button" data-open="1">⋯ &nbsp; Mostrar ${j-i+1} jugadas (${escapeHTML(moves[i].san)} – ${escapeHTML(moves[j].san)})</button></div>`;i=j;continue;}}
 html+=treeNode(i);
 if(i===compIndex&&candidates.length)html+=candidateBlock();
 }
 if(expandedOpening)html+=`<div class="tree-entry"><button class="tree-move muted" type="button" data-open="0">− &nbsp; Contraer jugadas anteriores</button></div>`;
 $('tree').innerHTML=html;
}
function selectMove(index,b){if(view==='learn'){learnReturn=null;learnStage='ready';learnSelected='';learnShowReply=false;view='summary';}
 currentIndex=index;branch=b||null;reply=null;seq=null;mejorFlecha=null;expandedStep=1;queryStep=null;secondary=null;taskMode=null;$('notice').classList.remove('show');render();}
function contextBar(){const m=currentMove();return `<div class="context-line"><span>⌁ Contexto: <strong>${escapeHTML(m.san)}</strong> · consultas asociadas: <strong>${countThreads(currentKey())}</strong></span><span class="chip">Posición vinculada</span></div>`;}
function intro(title,hint){return `<div class="view-intro"><h3>${title}</h3><span class="hint">${hint}</span></div>`;}
function taskCards(){return `<div class="demo-intro"><strong>Tres tareas</strong><small>Datos simulados</small></div><div class="demo-grid">
<button class="demo-card" data-task="plan"><span class="task-no">TAREA 1</span><strong>Revisar si una jugada fue un error</strong><small>Qué buscabas y qué hizo el rival.</small></button>
<button class="demo-card" data-task="compare"><span class="task-no">TAREA 2</span><strong>Comparar con otra posible</strong><small>Lista candidatas y prueba las respuestas del rival.</small></button>
<button class="demo-card" data-task="seq"><span class="task-no">TAREA 3</span><strong>Comprobar una idea</strong><small>Di qué esperas y reprodúcela con flechas.</small></button></div>`;}
// Plan 2: un error propio está revisado si su nodo quedó guardado o pendiente de análisis (Johnson 8.2).
const errKey=EJEMPLO?{22:'h3',34:'dc4'}:{};
const errDone=i=>{const s=nodeState[errKey[i]];return s?(s.pendingAnalysis?'pend':(s.saved&&!s.dirty?'ok':'')):'';};
function renderSummary(){const sel=!branch&&(mejorFlecha?errorRows.find(x=>x.index===mejorFlecha.origen):errorRows.find(x=>x.index===currentIndex)),own=OWN_ERRORS.filter(i=>errDone(i)).length;
 return `${lineaPartida()}<p class="err-progress" id="estado-motor">♞ ${escapeHTML(analisisEstado)}</p>`+contextBar()+intro('Errores prioritarios','Selecciona una fila')+`<p class="err-progress">Tus errores revisados: <b>${own} de ${OWN_ERRORS.length}</b></p><div class="table-wrap"><table class="results-table compact"><thead><tr><th>Jugada</th><th>Tipo</th><th>Mejor jugada</th></tr></thead><tbody>${errorRows.filter(x=>x.propio||verRival).map(x=>{const d=errDone(x.index);return `<tr class="${sel===x?'highlight-row':''}" data-jump="${x.index}" tabindex="0" title="Ir a la jugada ${x.no}"><td><b>${x.no}</b>${d==='ok'?' <span class="tag ok">✓ Revisado</span>':d==='pend'?' <span class="tag pick">◷ Pendiente</span>':''}${OWN_ERRORS.includes(x.index)?'':' <span class="src" style="display:inline">(rival)</span>'}</td><td><span class="kind ${x.grade}">${x.grade==='danger'?'✖':'⚠'} ${x.kind}</span></td><td><strong>${x.best}</strong></td></tr>`;}).join('')}</tbody></table></div>${sel?`<div class="detail-box"><b>${sel.no} · ${sel.kind}.</b> ${sel.error}<br><b>Idea:</b> ${sel.explanation}<div class="node-actions"><button type="button" class="mini" data-best="${sel.index}">Ver la mejor jugada en el tablero →</button></div>${accionesError(sel)}</div>`:detalleSinError()}${botonRival()}<p class="table-foot">Errores calculados con Stockfish en tu navegador.${EJEMPLO?' Las explicaciones del tutor siguen siendo de ejemplo.':''}</p>`;}
function renderAdvice(){return contextBar()+intro('Consejos por jugada','Síntesis de la posición de ejemplo')+`<div class="table-wrap"><table class="results-table" style="min-width:730px"><thead><tr><th>N.º</th><th>Fortalezas</th><th>Amenazas</th><th>Debilidades</th><th>Oportunidades</th><th>Consejos</th></tr></thead><tbody>${adviceRows.map(x=>`<tr class="${!branch&&currentIndex===x.index?'highlight-row':''}" data-jump="${x.index}" tabindex="0"><td><b>${x.no}</b></td><td>${x.strength}</td><td>${x.threat}</td><td>${x.weakness}</td><td>${x.chance}</td><td>${x.tip}</td></tr>`).join('')}</tbody></table></div><p class="table-foot">Haz clic en una fila para localizar la jugada.</p>`;}
function renderResources(){return contextBar()+intro('Referencias para aprender','Recursos educativos generales')+`<div class="table-wrap"><table class="results-table" style="min-width:490px"><thead><tr><th>N.º de jugada</th><th>Apertura / táctica</th><th>Recurso de referencia</th></tr></thead><tbody>${referenceRows.map(x=>`<tr class="${!branch&&currentIndex===x.index?'highlight-row':''}" data-jump="${x.index}" tabindex="0"><td><b>${x.no}</b></td><td>${x.concept}</td><td><a class="link-resource" href="${x.url}" target="_blank" rel="noopener noreferrer" title="Abrir recurso en otra pestaña" onclick="event.stopPropagation()">${x.resource} ↗</a></td></tr>`).join('')}</tbody></table></div><p class="table-foot">Enlaces externos generales de Lichess. No implican comprobación automática de la posición.</p>`;}
function getSteps(){if(branch||!EJEMPLO)return baseStepSets.generic;if(currentIndex===22)return baseStepSets.h3;if(currentIndex===34)return baseStepSets.dc4;if(currentIndex===41)return baseStepSets.qa2;return baseStepSets.generic;}
function simulatedAnswer(question,step){const q=question.toLocaleLowerCase('es');
 if(/d5|ruptura|centro/.test(q))return '...d5 significa que el peón negro de d6 avanza a d5. En este ejemplo es una forma de disputar el centro. Puedes revisar d5 en el tablero mediante «Probar».';
 if(/notaci|significa|símbolo|algebraic/.test(q))return 'En notación algebraica, 12. h3 indica que las blancas avanzan su peón a h3 en la jugada 12; 12... d5 es una respuesta de negras. Haz clic en el árbol para visualizar la posición.';
 if(/amenaz|rival|negras/.test(q))return 'Revisa primero jaques, capturas y amenazas. En el recorrido de muestra, el recurso ilustrativo de las negras es ...d5 para presionar el centro.';
 if(/mejor|alternativa|d4|compar|elegir/.test(q))return 'La demostración propone comparar 12. h3 con 12. d4. Esta preferencia es parte del guion didáctico; compruébala con «Probar» en lugar de aceptarla como infalible.';
 if(/error|por qu|equivoc|h3/.test(q))return 'El punto que se estudia no es que h3 sea ilegal, sino que dedica un tiempo a una medida preventiva mientras el centro necesita atención. La evaluación real dependería de un motor y de la posición exacta.';
 return `Respuesta de ejemplo para el paso ${step+1}: observa qué cambia en la posición, considera la respuesta del rival y contrasta tu idea en el tablero. Esta demo solo reconoce un conjunto limitado de consultas.`;
}
function appendThread(question,step){const slot=moveThreads(),item={q:question,a:simulatedAnswer(question,step)};if(!slot[step])slot[step]=[];slot[step].push(item);return item;}
function openSecondary(question,step,create=true){const item=create?appendThread(question,step):{q:question,a:simulatedAnswer(question,step)};
 queryStep=step;expandedStep=step;secondary={step,q:item.q,a:item.a,parentIndex:currentIndex,parentBranch:branch};view='chain';taskMode='doubt';hideMenu();render();$('results').scrollTop=0;}
function secondaryHtml(){if(!secondary)return '';return `<div class="secondary-box"><span class="secondary-label">↳ Duda secundaria · paso ${secondary.step+1}</span><h3>${escapeHTML(secondary.q)}</h3><p>${escapeHTML(secondary.a)}</p><button class="secondary-return" type="button" data-return-analysis>← Volver al análisis original</button><p style="color:#6d819c;font-size:10px">Al volver se conserva la jugada, el paso abierto y la consulta vinculada al árbol.</p></div>`;}
function renderChain(){const steps=getSteps(),messages=moveThreads();const introTask='';
 return contextBar()+introTask+secondaryHtml()+`<div class="chain-summary"><strong>Comprende la jugada en 4 pasos</strong><span class="chain-status">Pulsa una etapa para desplegarla</span></div>`+`<ol class="steps">${steps.map(([title,question,answer],i)=>{const open=expandedStep===i,done=i<expandedStep,items=messages[i]||[];return `<li class="step ${open?'active':''} ${done?'is-done':''}"><button type="button" class="step-main" data-step="${i}" aria-expanded="${open}"><span class="step-no">${done?'✓':i+1}</span><span><span class="step-heading">${i+1}. ${title}${items.length?` <span style="color:var(--blue);font-size:10px">· ${items.length} duda(s)</span>`:''}</span><span class="step-description">${question}</span></span><span class="step-expand" aria-hidden="true">${open?'⌃':'⌄'}</span></button>${open?`<div class="step-details"><p class="micro-caption">Resultado del paso</p><p>${answer}</p>${items.length?`<div class="thread">${items.map(item=>`<div class="thread-entry"><div class="sim-question">↳ ${escapeHTML(item.q)}</div><div class="sim-answer">${escapeHTML(item.a)}</div></div>`).join('')}</div>`:''}<div class="question-suggestions"><button type="button" data-preset="¿Qué significa ...d5?" data-preset-step="${i}">¿Qué significa ...d5?</button><button type="button" data-preset="¿Por qué es importante revisar el centro?" data-preset-step="${i}">¿Por qué revisar el centro?</button></div><button type="button" class="step-ask" data-ask="${i}">＋ Formular mi propia pregunta</button></div>`:''}</li>`;}).join('')}</ol><div class="chain-footer">Tus dudas quedan guardadas en su paso y puedes volver sin perderlas.</div>`;
}
function renderLearn(){const success=learnStage==='d4', tried=learnStage!=='ready';return `
 <div class="lesson-hero"><span class="eyebrow">Probar · práctica interactiva</span><h3>¿Qué jugarías en la jugada 12?</h3><p>Partimos de la posición tras <strong>11... Te8</strong>. No memorices una recomendación: compara dos movimientos y observa qué cambia en el tablero.</p></div>
 <div class="lesson-prompt"><strong>Tu reto:</strong> pulsa un peón blanco del tablero y elige dónde moverlo. Prueba <strong>d3 → d4</strong> (disputar el centro) o <strong>h2 → h3</strong> (prevenir molestias en el flanco).</div>
 <div class="lesson-status ${success?'success':learnStage==='h3'?'warning':''}" role="status">${escapeHTML(learnMessage)}</div>
 <div class="lesson-actions"><button data-lesson="hint">✧ Ver pista</button><button data-lesson="reset">↺ Reintentar</button>${tried?`<button data-lesson="reply" class="primary">${learnShowReply?'Ocultar':'Ver'} respuesta ...d5</button>`:''}<button data-lesson="exit">← Volver al análisis</button></div>
 ${learnHint?`<div class="task-badge">Pista: el peón de d3 puede avanzar una casilla hacia d4.</div>`:''}
 ${tried?`<div class="compare-box"><div class="compare-row ${success?'recommended':''}"><b>12. d4</b><span>En esta simulación ocupa más espacio central. Es la alternativa didáctica que queríamos explorar.</span></div><div class="compare-row ${!success?'recommended':''}"><b>12. h3</b><span>Previene posibles molestias en el flanco de rey, pero no desafía el centro de inmediato.</span></div></div>`:''}
 <p class="lesson-footer">Nota: este ejercicio permite únicamente las dos jugadas ilustrativas y la respuesta ...d5. No es un tablero de juego libre ni comprueba legalidad con un motor. Puedes regresar a tu análisis cuando quieras.</p>`;
}
function nodeKey(){return branch?branch:(errKey[currentIndex]||null);}
function renderNode(){const k=nodeKey();if(!k)return contextBar()+`<div class="detail-box">${EJEMPLO?'Esta jugada todavía no tiene un nodo de análisis. <button type="button" class="mini" data-node-go="h3">Abrir el nodo de 12. h3</button>':`Elige una jugada tuya y pulsa «Comparar con otra jugada» para analizarla.${esMia(currentIndex)?` <button type="button" class="mini" data-compare="${currentIndex}">Comparar ${escapeHTML(moves[currentIndex].san)} →</button>`:''}`}</div>`;
 const d=nodeData[k],s=nodeState[k],isBranch=!!alternatives[k],
  st=s.pendingAnalysis?['pending','◷ Pendiente de análisis']:s.saved&&!s.dirty?['saved','✓ Guardado con tus correcciones']:s.dirty?['pending','⟳ Cambiaste algo: revisa y confirma']:['proposed','◇ Propuesta de la IA'],
  others=isBranch?[...(EJEMPLO&&compIndex===22?['h3']:[]),...candidates].filter(x=>x!==k):(k==='h3'&&compIndex===22?candidates.slice():[]);
 return contextBar()+`<div class="node-head"><h3>${d.title}</h3><span class="node-status ${st[0]}" role="status">${st[1]}</span></div><ol class="node-fields">`+
 `<li class="node-field"><b>Objetivo</b><div><p>${escapeHTML(s.goal)}</p><div class="node-actions">${s.editGoal?d.goals.map(g=>`<button type="button" class="mini ${g===s.goal?'on':''}" data-node-goal="${escapeHTML(g)}">${escapeHTML(g)}</button>`).join(''):`<button type="button" class="mini" data-node-edit-goal>✎ Corregir objetivo</button>`}</div></div></li>`+
 `<li class="node-field"><b>${d.planLabel}</b><div>${s.plan?(s.plan==='No lo sé'?`<p>Aún no lo sabes: el análisis no asume una intención.</p>`:`<p>Entendí: <strong>${escapeHTML(d.said(s.plan))}</strong>.</p>`)+`<span class="src">Lo dijiste tú; no se toma como verdadero sin comprobarlo.</span><div class="node-actions"><button type="button" class="mini" data-node-plan="">✎ Corregir</button></div>`:`<p>${escapeHTML(d.ask)}</p><div class="node-actions">${d.plans.map(p=>`<button type="button" class="mini" data-node-plan="${escapeHTML(p)}">${escapeHTML(p)}</button>`).join('')}</div>`}</div></li>`+
 `<li class="node-field"><b>Criterios</b><div><div>${s.criteria.map(c=>`<span class="crit">${escapeHTML(c)}<button type="button" data-node-crit-del="${escapeHTML(c)}" aria-label="Quitar ${escapeHTML(c)}">×</button></span>`).join('')||'<span class="src">Sin criterios</span>'}</div><div class="node-actions">${s.addCrit?d.extra.filter(c=>!s.criteria.includes(c)).map(c=>`<button type="button" class="mini" data-node-crit="${escapeHTML(c)}">＋ ${escapeHTML(c)}</button>`).join(''):`<button type="button" class="mini" data-node-add-crit>＋ Añadir criterio</button>`}</div></div></li>`+
 (isBranch?branchEvidence(k):errorEvidence(k,d,s))+
 `<li class="node-field"><b>Resultado</b><div><p>${d.result(s)}</p><span class="src">${/^c\d/.test(k)?'Calculado con Stockfish.':/^e\d/.test(k)?'Calculado con Stockfish; tu plan y lo que hizo el rival los indicas tú.':'Simulado, sin motor.'}</span>${isBranch?chooseHtml(k):`<div class="node-actions"><button type="button" class="mini ${s.pendingAnalysis?'on':''}" data-node-pend aria-pressed="${s.pendingAnalysis}">◷ ${s.pendingAnalysis?'Quitar pendiente':'Dejar pendiente de análisis'}</button></div>`}</div></li></ol>`+
 `<div class="node-footer"><button type="button" class="confirm-btn" data-node-confirm ${s.saved&&!s.dirty?'disabled':''}>✓ Confirmar y guardar</button>${others.length?`<span class="compare-links">Comparar con: ${others.map(o=>`<button type="button" class="mini" data-node-go="${o}">${nodeData[o].short}</button>`).join('')}</span>`:''}${isBranch?'':`<button type="button" class="mini" data-node-next>Siguiente error →</button>`}</div>`;}
// Tarea 1 · 1.2: respuestas del rival (R1, R2) y su consecuencia con botones (Johnson 3.2).
function branchEvidence(k){const rs=replies[k]||[],sel=selectedReply();
 return `<li class="node-field"><b>Respuestas del rival</b><div><div class="node-actions">${rs.map(r=>`<button type="button" class="mini ${sel&&sel.id===r.id?'on':''}" data-node-reply="${r.id}"><span class="rid">${r.id}</span> ${escapeHTML(r.san)}${conseq[k+':'+r.id]?' ✓':''}</button>`).join('')}</div>${
  sel?`<p class="cq-q">¿Qué consecuencia tiene ${sel.id} (${escapeHTML(sel.san)})?</p><div class="node-actions">${CONSEQ.map(c=>`<button type="button" class="mini ${conseq[k+':'+sel.id]===c?'on':''}" data-node-conseq="${c}">${c}</button>`).join('')}</div>`
  :`<span class="src">Elige una respuesta para verla en el tablero. Puedes probar más de una: cada una es una variante.</span>`}</div></li>`;}
// Tarea 1 · 1.3: elegir una de las candidatas examinadas y explicar qué consecuencia influyó.
function chooseHtml(k){const why=(replies[k]||[]).filter(r=>conseq[k+':'+r.id]).map(r=>`${r.id} ${escapeHTML(r.san)} → ${escapeHTML(conseq[k+':'+r.id])}`);
 if(chosen===k)return `<p class="cq-q">★ Elegiste ${escapeHTML(alternatives[k].san)}. Influyó: ${why.join('; ')}.</p>`;
 return `<div class="node-actions"><button type="button" class="mini" data-node-choose ${examined(k)?'':'disabled'}>★ Elegir esta jugada</button></div>${examined(k)?'':'<span class="src">Antes de elegir, señala la consecuencia de al menos una respuesta.</span>'}`;}
// Tarea 2 · 2.2.3: qué hizo el rival, con botones (Johnson 3.2).
function errorEvidence(k,d,s){return `<li class="node-field"><b>Evidencia</b><div>${s.evidenceOpen?`<p>${d.evidence}</p>`:''}<div class="node-actions"><button type="button" class="mini ${s.evidenceOpen?'on':''}" data-node-evidence aria-pressed="${s.evidenceOpen}">${s.evidenceOpen?'Ocultar':'◎ Ver en el tablero'}</button></div><p class="cq-q">¿Qué hizo el rival con ${escapeHTML(d.rival)}?</p><div class="node-actions">${RIVAL_KIND.map(c=>`<button type="button" class="mini ${s.rivalKind===c?'on':''}" data-node-kind="${c}">${c}</button>`).join('')}</div></div></li>`;}
function nodeAction(btn){const ds=btn.dataset;
 if(ds.nodeGo!==undefined){currentIndex=ds.nodeGo==='h3'?22:compIndex;branch=ds.nodeGo==='h3'?null:ds.nodeGo;reply=null;view='node';secondary=null;queryStep=null;render();$('results').scrollTop=0;return true;}
 if(btn.hasAttribute('data-node-next')){if(!OWN_ERRORS.length)return true;const i=OWN_ERRORS.indexOf(currentIndex),next=OWN_ERRORS[(i+1)%OWN_ERRORS.length];selectMove(next);view='node';render();$('results').scrollTop=0;return true;}
 const k=nodeKey(),s=k&&nodeState[k];if(!s)return false;const changed=()=>{s.dirty=true;render();};
 if(ds.nodeReply!==undefined){reply={cand:k,id:ds.nodeReply};render();return true;}
 if(ds.nodeConseq!==undefined){const r=selectedReply();if(r){conseq[k+':'+r.id]=ds.nodeConseq;if(chosen===k)chosen=null;changed();}return true;}
 if(btn.hasAttribute('data-node-choose')){if(examined(k)){chosen=k;render();const n=$('notice');n.textContent='Elegiste '+alternatives[k].san+'. Puedes cambiar de idea eligiendo otra candidata.';n.classList.add('show');}return true;}
 if(ds.nodeKind!==undefined){s.rivalKind=ds.nodeKind;changed();return true;}
 if(btn.hasAttribute('data-node-pend')){s.pendingAnalysis=!s.pendingAnalysis;render();return true;}
 if(btn.hasAttribute('data-node-edit-goal')){s.editGoal=true;renderResult();return true;}
 if(ds.nodeGoal!==undefined){s.editGoal=false;if(ds.nodeGoal!==s.goal){s.goal=ds.nodeGoal;changed();}else renderResult();return true;}
 if(ds.nodePlan!==undefined){s.plan=ds.nodePlan||null;changed();return true;}
 if(btn.hasAttribute('data-node-add-crit')){s.addCrit=true;renderResult();return true;}
 if(ds.nodeCrit!==undefined){s.criteria.push(ds.nodeCrit);s.addCrit=false;changed();return true;}
 if(ds.nodeCritDel!==undefined){s.criteria=s.criteria.filter(c=>c!==ds.nodeCritDel);changed();return true;}
 if(btn.hasAttribute('data-node-evidence')){s.evidenceOpen=!s.evidenceOpen;render();return true;}
 if(btn.hasAttribute('data-node-confirm')){s.saved=true;s.dirty=false;s.editGoal=false;s.addCrit=false;render();const n=$('notice');n.textContent='Nodo guardado con tus correcciones. Si cambias algo, quedará pendiente de revisar.';n.classList.add('show');return true;}
 return false;}
function renderResult(){const labels={summary:['Resumen de errores','Observaciones destacadas de la partida'],advice:['Consejos','Fortalezas, amenazas y recomendaciones'],resources:['Referencias','Recursos para estudiar'],chain:['Cadena de análisis','Una explicación dividida en objetivos pequeños'],node:['Nodo de análisis','Objetivo, tu plan, criterios, evidencia y resultado'],learn:['Probar · tablero interactivo','Prueba la candidata en el tablero']};
 $('result-title').textContent=labels[view][0];$('result-subtitle').textContent=labels[view][1];
 $('results').innerHTML=seqHtml()+({summary:renderSummary,advice:renderAdvice,resources:renderResources,chain:renderChain,node:renderNode,learn:renderLearn})[view]();
 $('composer-context').textContent=`${view==='learn'?'Práctica': 'Vinculada a '+currentMove().san}${queryStep!==null&&view==='chain'?' · paso '+(queryStep+1):''}`;
 $('question').disabled=view==='learn';$('ask-form').querySelector('.send').disabled=view==='learn';
 $('question').placeholder=view==='learn'?'Vuelve al análisis para plantear preguntas...':'Pregunta sobre esta jugada o un paso del análisis...';
 document.querySelectorAll('.view-option').forEach(el=>{el.classList.toggle('chosen',el.dataset.view===view);el.setAttribute('aria-pressed',String(el.dataset.view===view));});document.querySelectorAll('.view-tab').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.view===view)));
}
// Tarea 3 · se abre encima del análisis, sin reemplazarlo (Johnson 2.5); ◀ ▶ para avanzar y retroceder (8.5).
function seqHtml(){if(!seq)return '';const n=SEQ.moves.length,end=seq.step===n,exp=EXPECTS.find(e=>e.id===seq.expect);
 // 3.1.3 Describir qué se espera (Plan 3: completar 3.1 antes de reproducir).
 const expectBlock=`<p class="cq-q">¿Qué esperas que pase al final de la secuencia?</p><div class="node-actions">${EXPECTS.map(e=>`<button type="button" class="mini ${seq.expect===e.id?'on':''}" data-seq-expect="${e.id}" aria-pressed="${seq.expect===e.id}">${escapeHTML(e.text)}</button>`).join('')}</div>`;
 // 3.3.2 Explicar si ocurrió lo esperado.
 let verdict='';if(end&&exp){const c=SEQ.changes.find(x=>x.expect===exp.id);
  verdict=!c?`<div class="detail-box"><b>¿Ocurrió lo esperado? No.</b> Esperabas: ${escapeHTML(exp.text.toLowerCase())}. En la posición final no ocurre.</div>`
   :seq.marked.includes(c.sq)?`<div class="detail-box"><b>¿Ocurrió lo esperado? Sí.</b> Esperabas: ${escapeHTML(exp.text.toLowerCase())}. Ocurrió en ${c.sq} y lo produjo ${escapeHTML(c.by)}.</div>`
   :`<div class="detail-box">Para comprobar lo que esperabas (${escapeHTML(exp.text.toLowerCase())}), señala en el tablero el cambio que lo muestra.</div>`;}
 return `<div class="secondary-box"><span class="secondary-label">▶ Probar la línea que propone la IA</span><h3>${SEQ.title}</h3>
 ${seq.step===0||!exp?expectBlock:`<p class="src">Esperas: <b>${escapeHTML(exp.text)}</b></p>`}
 <ol class="seq-moves">${SEQ.moves.map((m,i)=>`<li class="${i<seq.step?'done':''} ${i===seq.step-1?'now':''}">${i<seq.step?'✓ ':''}${escapeHTML(m.san)}</li>`).join('')}</ol>
 <div class="lesson-actions"><button type="button" data-seq="prev" ${seq.step===0?'disabled':''}>◀ Anterior</button><span class="seq-count">Movimiento ${seq.step} de ${n}</span><button type="button" data-seq="next" class="primary" ${end||!exp?'disabled':''}>Siguiente ▶</button></div>
 ${!exp?`<p class="src">Primero elige qué esperas; después reproduce la secuencia.</p>`:''}
 ${end?`<p class="micro-caption">Lo que ocurrió: señálalo en el tablero</p><ul class="seq-changes">${SEQ.changes.map(c=>{const on=seq.marked.includes(c.sq);return `<li class="${on?'done':''}"><span>${on?'✓':'○'} ${escapeHTML(c.text)}<span class="src" style="display:block">Lo produjo: ${escapeHTML(c.by)}</span></span><button type="button" class="mini ${on?'on':''}" data-seq-mark="${c.sq}" aria-pressed="${on}">◆ Señalar en ${c.sq}</button></li>`;}).join('')}</ul><p class="src">${seq.marked.length} de ${SEQ.changes.length} cambios señalados</p>${verdict}`
  :exp?`<p class="src">Avanza hasta el final para comprobar si ocurre lo que esperas.</p>`:''}
 <button class="secondary-return" type="button" data-seq="close">← Volver al análisis</button></div>`;}
function openSeq(){if(view==='learn')exitLearn('summary');seq={step:0,marked:[],expect:null};reply=null;render();$('results').scrollTop=0;}
function seqStep(d){if(!seq||(d>0&&!seq.expect))return;seq.step=Math.min(SEQ.moves.length,Math.max(0,seq.step+d));render();}
function render(){renderBoard();renderTree();renderResult();}
function hideMenu(){const el=$('view-menu');if(!el)return;el.hidden=true;$('view-toggle').setAttribute('aria-expanded','false');}
function beginLearn(){if(view!=='learn')learnReturn={index:currentIndex,branch,view,taskMode,expandedStep,queryStep,secondary};currentIndex=21;branch=null;view='learn';taskMode='learn';secondary=null;queryStep=null;learnStage='ready';learnSelected='';learnShowReply=false;learnHint=false;learnMessage='Selecciona el peón de d3 y luego la casilla d4. También puedes probar h2 → h3.';hideMenu();render();$('results').scrollTop=0;}
function exitLearn(nextView=null){const original=learnReturn;if(original){currentIndex=original.index;branch=original.branch;expandedStep=original.expandedStep;queryStep=original.queryStep;}learnReturn=null;learnStage='ready';learnSelected='';learnShowReply=false;view=nextView||(original?original.view:'summary');secondary=nextView?null:(original?original.secondary:null);taskMode=nextView?null:(original?original.taskMode:null);render();$('results').scrollTop=0;}
function setView(next){if(next==='learn'){beginLearn();return;}if(view==='learn'){exitLearn(next);hideMenu();return;}view=next;expandedStep=1;queryStep=null;secondary=null;taskMode=null;hideMenu();render();$('results').scrollTop=0;}
function startTask(which){hideMenu();$('notice').classList.remove('show');if(which==='seq'){openSeq();return;}if(which==='learn'){beginLearn();return;}if(which==='compare'){compararJugada(currentIndex);return;}if(which==='plan'){currentIndex=22;branch=null;view='node';expandedStep=1;queryStep=null;secondary=null;taskMode=which;render();$('results').scrollTop=0;return;}currentIndex=22;branch=null;view='chain';expandedStep=1;queryStep=null;secondary=null;taskMode=which;if(which==='doubt'){expandedStep=2;openSecondary('¿Qué significa ...d5 y por qué es una amenaza?',2,true);}else{render();$('results').scrollTop=0;}}
function lessonSquare(sq){if(view!=='learn')return;if(learnStage!=='ready'){learnMessage='Ya probaste un movimiento. Pulsa «Reintentar» para elegir otro.';renderResult();return;}
 if(!learnSelected){if(sq==='d3'||sq==='h2'){learnSelected='$'+sq;learnMessage=`Has seleccionado el peón de ${sq}. Ahora pulsa ${sq==='d3'?'d4':'h3'} para completar el movimiento.`;}else learnMessage='En este ejercicio, selecciona primero el peón de d3 o de h2.';renderBoard();renderResult();return;}
 const origin=learnSelected.slice(1),expected=origin==='d3'?'d4':'h3';
 if(sq===origin){learnSelected='';learnMessage='Selección cancelada. Elige un peón.';}
 else if(sq===expected){learnStage=expected;learnSelected='';learnShowReply=false;learnMessage=expected==='d4'?'¡Bien! Has probado 12. d4. En nuestro ejemplo, esto disputa el centro. Es una alternativa que merece compararse con 12. h3.':'Has probado 12. h3. Es una jugada preventiva, pero en este ejemplo no enfrenta de inmediato la presión central. Prueba también 12. d4.';}
 else if(sq==='d3'||sq==='h2'){learnSelected='$'+sq;learnMessage=`Peón de ${sq} seleccionado. Pulsa ${sq==='d3'?'d4':'h3'}.`;}
 else learnMessage=`En este ejercicio, el peón de ${origin} solo se mueve a ${expected}. Prueba esa casilla o elige otro peón.`;
 renderBoard();renderResult();
}
$('board').addEventListener('click',e=>{const sq=e.target.closest('[data-square]');if(sq)lessonSquare(sq.dataset.square);});
$('view-tabs').addEventListener('click',e=>{const btn=e.target.closest('button[data-view]');if(btn){seq=null;setView(btn.dataset.view);}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(secondary){secondary=null;taskMode='error';renderResult();}hideMenu();}});
$('tree').addEventListener('click',e=>{const btn=e.target.closest('button');if(!btn)return;if(btn.hasAttribute('data-index'))selectMove(+btn.dataset.index);else if(btn.hasAttribute('data-branch')){selectMove(compIndex,btn.dataset.branch);view='node';render();}
 else if(btn.hasAttribute('data-reply')){reply={cand:branch,id:btn.dataset.reply};seq=null;view='node';render();}
 else if(btn.hasAttribute('data-add-cand')){const id=btn.dataset.addCand;if(candidates.length+1<MAX_CAND&&!candidates.includes(id))candidates.push(id);selectMove(compIndex,id);view='node';render();}
 else if(btn.hasAttribute('data-open')){expandedOpening=btn.dataset.open==='1';renderTree();}});
$('results').addEventListener('click',e=>{
 if(e.target.closest('a'))return;
 const row=e.target.closest('[data-jump]');if(row){selectMove(+row.dataset.jump);return;}
 const btn=e.target.closest('button');if(!btn)return;
 if(btn.dataset.task){startTask(btn.dataset.task);return;}
 if(btn.dataset.seq){if(btn.dataset.seq==='close'){seq=null;render();}else seqStep(btn.dataset.seq==='next'?1:-1);return;}
 if(btn.dataset.seqExpect){seq.expect=btn.dataset.seqExpect;render();return;}
 if(btn.dataset.seqMark){const sq=btn.dataset.seqMark;seq.marked=seq.marked.includes(sq)?seq.marked.filter(x=>x!==sq):[...seq.marked,sq];render();return;}
 if(btn.dataset.compare){compararJugada(+btn.dataset.compare);return;}
 if(btn.hasAttribute('data-ver-rival')){verRival=!verRival;renderResult();return;}
 if(btn.dataset.best){const r=errorRows.find(x=>x.index===+btn.dataset.best);if(r){selectMove(Math.max(0,r.index-1));mejorFlecha={index:currentIndex,origen:r.index,from:r.bestFrom,to:r.bestTo};render();}return;}
 if(btn.dataset.openError){selectMove(+btn.dataset.openError);view='node';render();$('results').scrollTop=0;return;}
 if(nodeAction(btn))return;
 if(btn.hasAttribute('data-return-analysis')){secondary=null;taskMode='error';queryStep=null;render();$('results').scrollTop=0;return;}
 if(btn.dataset.preset){openSecondary(btn.dataset.preset,+btn.dataset.presetStep,true);return;}
 if(btn.hasAttribute('data-step')){const i=+btn.dataset.step;expandedStep=expandedStep===i?-1:i;queryStep=null;renderResult();return;}
 if(btn.hasAttribute('data-ask')){queryStep=+btn.dataset.ask;$('composer-context').textContent=`Vinculada a ${currentMove().san} · paso ${queryStep+1}`;$('question').placeholder=`Pregunta sobre el paso ${queryStep+1}...`;$('question').focus();return;}
 if(btn.hasAttribute('data-lesson')){
  if(btn.dataset.lesson==='hint'){learnHint=true;learnMessage='Observa el peón blanco de d3 y busca una casilla central a la que pueda avanzar.';renderResult();}
  else if(btn.dataset.lesson==='reset'){learnStage='ready';learnSelected='';learnShowReply=false;learnHint=false;learnMessage='Selecciona d3 y luego d4, o prueba h2 → h3.';render();}
  else if(btn.dataset.lesson==='reply'){learnShowReply=!learnShowReply;learnMessage=learnShowReply?'Se muestra ...d5 como respuesta de negras, únicamente dentro del ejemplo guiado.':'Vuelves a ver la posición tras tu movimiento.';renderBoard();renderResult();}
  else if(btn.dataset.lesson==='exit')exitLearn();
 }
});
$('results').addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-jump]')){e.preventDefault();selectMove(+e.target.dataset.jump);}});
$('prev').addEventListener('click',()=>{if(seq){seqStep(-1);return;}if(view==='learn')return;if(branch)selectMove(compIndex-1);else selectMove(Math.max(0,currentIndex-1));});
$('next').addEventListener('click',()=>{if(seq){seqStep(1);return;}if(view==='learn')return;if(branch)selectMove(Math.min(moves.length-1,compIndex+1));else selectMove(Math.min(moves.length-1,currentIndex+1));});
$('ask-form').addEventListener('submit',e=>{
 e.preventDefault();if(view==='learn')return;const field=$('question'),content=field.value.trim();if(!content)return;
 const step=queryStep===null?1:queryStep;
 field.value='';openSecondary(content,step,true);
 const note=$('notice');note.textContent='Respuesta simulada y vinculada a '+currentMove().san+'. Puedes volver al análisis original.';note.classList.add('show');
});
$('reset').addEventListener('click',()=>{currentIndex=EJEMPLO?22:moves.length-1;branch=null;view='summary';expandedStep=1;queryStep=null;expandedOpening=false;secondary=null;taskMode=null;learnReturn=null;learnStage='ready';learnSelected='';learnShowReply=false;learnHint=false;resetNodes();
 for(const key of Object.keys(threads))delete threads[key];$('question').value='';$('notice').classList.remove('show');hideMenu();render();$('results').scrollTop=0;});
render();
// Datos de la partida en la interfaz: jugadores, origen y orientación del tablero.
function lineaPartida(){const p=IAJ.partida,rival=NEGRAS?p.blancas:p.negras,url=/^https:\/\//.test(p.url)?p.url:'';
 const datos=EJEMPLO?'<b>Partida terminada importada de Lichess</b> (ejemplo).':`<b>vs ${escapeHTML(rival)}</b> · ${escapeHTML([p.fuente,p.fecha,p.resultado].filter(Boolean).join(' · '))}${url?` · <a class="link-resource" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">ver original ↗</a>`:''}.`;
 return `<div class="import-line">♙ ${datos} Selecciona un error para revisarlo. <button type="button" class="mini" data-importar>${EJEMPLO?'Importar tu partida':'Importar otra partida'}</button></div>`;}
(function prepararPartida(){const p=IAJ.partida,info=document.querySelectorAll('.board-info');
 const jugador=(el,negras,nombre,meta)=>{el.querySelector('.player').innerHTML=`<span class="player-icon ${negras?'black':''}" aria-hidden="true">${negras?'♟':'♙'}</span><span>${escapeHTML(nombre)} <span class="player-meta">· ${meta}</span></span>`;};
 if(!EJEMPLO&&info.length>=2){jugador(info[0],!NEGRAS,NEGRAS?p.blancas:p.negras,'rival · '+(NEGRAS?'blancas':'negras'));jugador(info[1],NEGRAS,NEGRAS?p.negras:p.blancas,'tú · '+(NEGRAS?'negras':'blancas'));
  info[0].querySelector('.subtle').textContent=[p.fuente,p.fecha].filter(Boolean).join(' · ');info[1].querySelector('.subtle').textContent=NEGRAS?'Vista desde negras':'Vista desde blancas';}
 if(NEGRAS)for(const s of ['.ranks','.files']){const el=document.querySelector('.board-frame '+s);if(el)el.append(...[...el.children].reverse());}
 const sub=document.querySelector('.panel-header .subtle');if(sub&&!EJEMPLO)sub.textContent='Importada de '+p.fuente;
 // «Probar» es un ejercicio escrito para la jugada 12 de la partida de ejemplo.
 if(!EJEMPLO){const t=document.querySelector('.view-tab[data-view="learn"]');if(t)t.hidden=true;}
})();
// Explicación de cualquier error propio armada con los datos del motor (explicar.js).
function nodoError(f,ex){const san=ex.jugada,txt=s=>escapeHTML(s),prob=IAJ.explicar.problema(ex),r=ex.respuesta;
 const real=ex.jugoRival?(ex.rivalAcerto?` En la partida el rival jugó justo eso: ${txt(ex.jugoRival)}.`:` En la partida el rival jugó ${txt(ex.jugoRival)}.`):'';
 return {short:san,title:`${txt(san)} <span class="tag mine">Jugaste</span>`,goals:[`Entender por qué ${san} fue un error`,`Saber si ${f.best} era mejor`],
  ask:`¿Qué buscabas con ${san}?`,planLabel:'Tu plan',said:p=>'querías '+p.charAt(0).toLowerCase()+p.slice(1),
  plans:['Atacar una pieza','Defender una pieza','Mejorar una pieza','No lo sé'],criteria:['Material'],extra:['Seguridad del rey','Capturas disponibles','Piezas sin defensa'],
  rival:ex.jugoRival||(r?r.san:'su respuesta'),arrows:r?[[r.from,r.to,'rival']]:[],
  evidence:`Según Stockfish, ${txt(prob)}.${real}`,
  result:s=>{const idea=s.plan&&s.plan!=='No lo sé'?`Tu idea (${txt(s.plan.charAt(0).toLowerCase()+s.plan.slice(1))}) explica ${txt(san)}, pero `:`${txt(san)}: `;
   return `${idea}${txt(prob)}. ${txt(f.error)} Era mejor <strong>${txt(f.best)}</strong>.`;}};}
function prepararExplicaciones(filas){if(!IAJ.explicar)return;
 for(const f of filas){if(!f.propio||(errKey[f.index]&&!/^e\d/.test(errKey[f.index])))continue;
  const ex=IAJ.explicar.error(f);if(!ex)continue;const k='e'+f.index;errKey[f.index]=k;nodeData[k]=nodoError(f,ex);
  if(!nodeState[k])nodeState[k]={goal:nodeData[k].goals[0],plan:null,criteria:[...nodeData[k].criteria],evidenceOpen:false,editGoal:false,addCrit:false,saved:false,dirty:false,rivalKind:null,pendingAnalysis:false};}}
window.IAJ.app={cargarCandidatas(lista,abrir){if(!lista.length){analisisEstado='Stockfish no encontró alternativas para esta jugada.';render();return;}
 for(const k of Object.keys(alternatives))delete alternatives[k];for(const k of Object.keys(replies))delete replies[k];
 lista.forEach(c=>{alternatives[c.key]={san:c.san,from:c.from,to:c.to,fen:c.fen,base:c.base,aim:'Stockfish: '+c.texto};
  replies[c.key]=c.replies.map(r=>({id:r.id,san:r.san+' ('+r.texto+')',from:r.from,to:r.to,fen:r.fen}));
  nodeData[c.key]={short:c.san,title:`${escapeHTML(c.san)} <span class="tag alt">Rama</span>`,goals:[`Saber si ${c.san} era mejor que tu jugada`,`Entender qué cambia con ${c.san}`],ask:'¿Qué quieres comparar?',planLabel:'Qué comparar',said:p=>'quieres comparar '+p.charAt(0).toLowerCase()+p.slice(1),plans:['Quién controla el centro','La seguridad del rey','No lo sé'],criteria:['Control del centro'],extra:['Seguridad del rey','Desarrollo','Material'],evidence:'',arrows:[],result:()=>`Según Stockfish, después de ${c.san} la evaluación queda en ${c.texto}. Mira qué puede responder el rival.`};
  nodeState[c.key]={goal:nodeData[c.key].goals[0],plan:null,criteria:[...nodeData[c.key].criteria],evidenceOpen:false,editGoal:false,addCrit:false,saved:false,dirty:false,rivalKind:null,pendingAnalysis:false};});
 candidatasIniciales=lista.slice(0,2).map(c=>c.key);candidates=candidatasIniciales.slice();
 if(branch&&!alternatives[branch]){branch=null;reply=null;}chosen=null;for(const k of Object.keys(conseq))delete conseq[k];
 compIndex=lista[0].base+1;if(abrir){currentIndex=compIndex;branch=candidates[0];reply=null;seq=null;mejorFlecha=null;view='node';}
 analisisEstado='Alternativas para '+moves[compIndex].san+' calculadas con Stockfish.';render();},
actualizarErrores(filas,estado){errorRows=filas;prepararExplicaciones(filas);OWN_ERRORS=filas.filter(f=>f.propio).map(f=>f.index);analisisEstado=estado;render();},estado(t){analisisEstado=t;const el=document.getElementById('estado-motor');if(el)el.textContent='♞ '+t;}};
