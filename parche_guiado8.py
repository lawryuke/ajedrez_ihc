import re,io
p='IAjedrez_guiado_mejorado.html'; s=io.open(p,encoding='utf-8').read()
def R(a,b):
    global s
    assert s.count(a)==1,('NO',a[:70]); s=s.replace(a,b)
# 1) Respuestas predeterminadas al iniciar cada error: una por parte aún no vista, sin notación.
i=s.index(" return [];\n if(!E)return [`¿Qué pasó con ${s}?`")
j=s.index(" return out.slice(0,3);}",i)+len(" return out.slice(0,3);}")
s=s[:i]+""" if(!E)return ['¿Qué pasó?','¿Cómo sigue?'];
 const h=S.hecho[S.idx]||{},out=[];
 if(!h.que)out.push('¿Qué pasó?');
 if(!h.mejor)out.push(E.propio?'¿Qué debí jugar?':'¿Qué debió jugar el rival?');
 if(!h.comparar)out.push('Compárala con otra jugada');
 if(!h.sigue)out.push('¿Cómo sigue?');
 return out;}"""+s[j:]
# 2) Tocar una respuesta la envía.
R("$('sugs').addEventListener('click',e=>{const b=e.target.closest('[data-sug]');if(!b)return;const f=$('question');f.value=b.dataset.sug;f.focus();});",
  "$('sugs').addEventListener('click',e=>{const b=e.target.closest('[data-sug]');if(!b)return;enviar(b.dataset.sug);$('question').focus();});")
R('aria-label="Ejemplos: tocar uno lo escribe en el campo"','aria-label="Respuestas rápidas"')
# 3) Ficha completa: visto en lugar de los puntos.
R("const det=E?(E.propio?(S.hecho[i]?","const ok=E&&SECS.every(x=>S.hecho[i]&&S.hecho[i][x]);\n  const det=ok?'<span class=\"h-ok\" aria-label=\"completo\">✓</span>':E?(E.propio?(S.hecho[i]?")
R("const tit=(E?`${E.propio?'Tu error grave':'Error del rival'}`:'Jugada sin error')+","const tit=(E?`${E.propio?'Tu error grave':'Error del rival'}`:'Jugada sin error')+(E&&SECS.every(x=>S.hecho[i]&&S.hecho[i][x])?' · completo':'')+")
R(".hilos .h-otras{",".hilos .h-ok{display:inline-block;min-width:30px;text-align:center;color:var(--teal);font-weight:800;font-size:12px}.hilos button.ok{border-color:#9fd8cc;background:#f2fbf8}.hilos .h-otras{")
R("return `<button type=\"button\" class=\"${i===S.idx?'on':''}\"","return `<button type=\"button\" class=\"${i===S.idx?'on':''}${ok?' ok':''}\"")
io.open(p,'w',encoding='utf-8').write(s);print('ok')
