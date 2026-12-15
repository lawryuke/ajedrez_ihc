#!/usr/bin/env python3
"""Genera las tablas y los datos de los gráficos de evaluacion_interfaz.tex a partir de los CSV del rastreo ocular.

Uso (desde esta carpeta):  python3 datos.py   y luego   latexmk -xelatex evaluacion_interfaz.tex

Para sumar participantes: exporta sus CSV del panel de rastreo a docs/mapa_calor/<carpeta>/ y agrega una línea en SESIONES.
  carpeta, participante: como aparecen en el CSV.
  fecha: inicio de la fecha de la sesión en iajedrez-rastreo-metricas.csv (separa dos sesiones de la misma persona).
  version: 'facil' (IAjedrez_facil.html, la interfaz evaluada) o 'anterior' (IAjedrez_motor.html, para comparar).
  excluir: tareas que no cuentan, con el motivo.
"""
import csv, os, statistics
from collections import defaultdict, OrderedDict

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'docs', 'mapa_calor')
SALIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'datos')

SESIONES = [
    # interfaz anterior (IAjedrez_motor.html), 14 de diciembre
    dict(carpeta='usuario01', participante='P02', fecha='2026-12-14T19:25', version='anterior', excluir={'t3': 'terminó en 9,6 s y sin clics'}),
    dict(carpeta='usuario01', participante='P10', fecha='2026-12-14T19:42', version='anterior', excluir={}),
    dict(carpeta='usuario02', participante='P01', fecha='2026-12-15T02:48', version='anterior', excluir={}),
    # versión fácil (IAjedrez_facil.html), 15 de diciembre
    dict(carpeta='roni', participante='roni', fecha='2026-12-15T16:34', version='facil', excluir={}),
]
TAREAS = OrderedDict([('t1', 'Revisar un error'), ('t2', 'Comparar jugadas'), ('t3', 'Probar una idea')])
ESPERADO = {'t1': 60, 't2': 80, 't3': 50}
CAMINO = {'t1': 3, 't2': 4, 't3': 4}
# Áreas de interés agrupadas para los gráficos (el resto va a «Otras»).
GRUPOS = OrderedDict([
    ('Tablero', ['tablero']),
    ('Explicación', ['explicacion', 'respuestas']),
    ('Pasos y «Siguiente»', ['pasos']),
    ('Tus errores', ['errores']),
    ('Jugadores y evaluación', ['jugadores', 'evaluacion', 'modo']),
    ('Otras', None),
])
TRAMO = 5  # segundos


def num(x):
    return f'{x:.1f}'.replace('.', ',')


def leer(carpeta, archivo):
    with open(os.path.join(RAIZ, carpeta, archivo), encoding='utf-8-sig') as f:
        return list(csv.DictReader(f))


def grupo(aoi):
    for g, l in GRUPOS.items():
        if l and aoi in l:
            return g
    return 'Otras'


def cargar():
    """Una entrada por sesión: tiempos, facilidad, camino y permanencia por área y por tramo."""
    out = []
    for s in SESIONES:
        todas = [r for r in leer(s['carpeta'], 'iajedrez-rastreo-metricas.csv') if r['participante'] == s['participante']]
        met = todas
        fechas = sorted({r['fecha'] for r in met})
        fecha = next(f for f in fechas if f.startswith(s['fecha']))
        n_sesion = fechas.index(fecha)
        met = [r for r in met if r['fecha'] == fecha]
        tareas_sesion = list(OrderedDict.fromkeys(r['tarea'] for r in met))
        # iajedrez-tiempos.csv no trae la fecha: la k-ésima fila de una tarea de esa persona es su k-ésima sesión con esa tarea.
        tiempos = defaultdict(list)
        for r in leer(s['carpeta'], 'iajedrez-tiempos.csv'):
            if r['participante'] == s['participante']:
                tiempos[r['tarea'].split(' · ')[0].replace('Tarea ', 't')].append(r)
        # Lo mismo con los tramos: cada vez que el tramo vuelve a 0 empieza otra tarea.
        tramos = defaultdict(list)
        actual = None
        for r in leer(s['carpeta'], 'iajedrez-rastreo-tramos.csv'):
            if r['participante'] != s['participante']:
                actual = None
                continue
            if actual is None or actual[0] != r['tarea'] or (float(r['tramo_inicio_s']) == 0 and actual[1] > 0):
                actual = [r['tarea'], 0, []]
                tramos[r['tarea']].append(actual[2])
            actual[1] = float(r['tramo_inicio_s'])
            actual[2].append(r)
        ses = dict(s, fecha_completa=fecha, precision=met[0]['precision_px'], tareas={})
        for t in tareas_sesion:
            if t in s['excluir']:
                continue
            k = sum(1 for f in fechas[:n_sesion] if any(r['tarea'] == t and r['fecha'] == f for r in todas))
            tf = tiempos[t][k]
            perm = defaultdict(int)
            for r in met:
                if r['tarea'] == t and r['aoi'] not in ('consigna', 'fuera'):
                    perm[grupo(r['aoi'])] += int(r['permanencia_ms'])
            evol = defaultdict(lambda: defaultdict(int))
            for r in tramos[t][k]:
                if r['area'] not in ('consigna', 'fuera'):
                    evol[int(float(r['tramo_inicio_s']) // TRAMO)][grupo(r['area'])] += int(r['permanencia_ms'])
            subs = [float(tf[f'subtarea_{i}_s']) if tf.get(f'subtarea_{i}_s') else None for i in (1, 2, 3)]
            ses['tareas'][t] = dict(real=float(tf['real_s']), seq=int(tf['facilidad_1_7']) if tf['facilidad_1_7'] else None,
                                    camino=int(tf['camino_en_orden']), clics=int(tf['clics']), perm=perm, evol=evol, subs=subs)
        out.append(ses)
    return out


def escribir(nombre, texto):
    os.makedirs(SALIDA, exist_ok=True)
    with open(os.path.join(SALIDA, nombre), 'w', encoding='utf-8') as f:
        f.write(texto)


def media(l):
    l = [x for x in l if x is not None]
    return statistics.mean(l) if l else None


def main():
    S = cargar()
    V = {'facil': [s for s in S if s['version'] == 'facil'], 'anterior': [s for s in S if s['version'] == 'anterior']}
    nombre = lambda s: s['participante'].capitalize() if not s['participante'].startswith('P') else s['participante'] + ('' if s['carpeta'] == 'usuario01' else '$^\\ast$')

    # Participantes
    filas = []
    for s in S:
        excl = '; '.join(f"tarea {t[1]}: {m}" for t, m in s['excluir'].items()) or '—'
        filas.append(f"{nombre(s)} & {'Versión fácil' if s['version'] == 'facil' else 'Anterior'} & {s['fecha_completa'][:10]} & {s['precision']} px & {len(s['tareas'])} de 3 & {excl}\\\\")
    escribir('participantes.tex', '\n'.join(filas) + '\n')
    n_facil = len(V['facil'])
    escribir('n.tex', f"\\newcommand{{\\nfacil}}{{{n_facil}}}\\newcommand{{\\nanterior}}{{{len(V['anterior'])}}}\n")

    # Tiempos por participante (versión fácil) con sus subtareas
    filas = []
    for s in V['facil']:
        for t, tt in TAREAS.items():
            x = s['tareas'].get(t)
            if not x:
                continue
            subs = ' · '.join(num(v) if v is not None else '—' for v in x['subs'][:2 if t == 't1' else 3])
            filas.append(f"{nombre(s)} & {t[1]}. {tt} & {ESPERADO[t]} s & \\textbf{{{num(x['real'])} s}} & {('+' if x['real'] > ESPERADO[t] else '')}{num(x['real'] - ESPERADO[t])} & {x['camino']} de {CAMINO[t]} & {x['clics']} & {x['seq'] if x['seq'] else '—'} & {subs}\\\\")
    escribir('tiempos_facil.tex', '\n'.join(filas) + '\n')

    # Resumen por tarea: versión fácil frente a la anterior
    filas = []
    for t, tt in TAREAS.items():
        def col(v):
            l = [s['tareas'][t] for s in V[v] if t in s['tareas']]
            if not l:
                return '—', '—', '0'
            return num(media([x['real'] for x in l])) + ' s', num(media([x['seq'] for x in l])) if media([x['seq'] for x in l]) else '—', str(len(l))
        fa, fs, fn = col('facil')
        aa, as_, an = col('anterior')
        filas.append(f"{t[1]}. {tt} & {ESPERADO[t]} s & \\textbf{{{fa}}} ({fn}) & {aa} ({an}) & \\textbf{{{fs}}} & {as_}\\\\")
    escribir('resumen.tex', '\n'.join(filas) + '\n')

    # Dónde miró: porcentaje de permanencia por grupo de áreas (versión fácil)
    filas = []
    for t, tt in TAREAS.items():
        tot = defaultdict(int)
        for s in V['facil']:
            if t in s['tareas']:
                for g, v in s['tareas'][t]['perm'].items():
                    tot[g] += v
        suma = sum(tot.values()) or 1
        filas.append(f"{t[1]}. {tt} & " + ' & '.join(f"{round(tot[g] * 100 / suma)}\\,\\%" for g in GRUPOS) + '\\\\')
    escribir('areas.tex', '\n'.join(filas) + '\n')

    # Evolución temporal: en cada tramo de 5 s, qué parte del tiempo se miró cada grupo (versión fácil, todos juntos)
    for t in TAREAS:
        ev = defaultdict(lambda: defaultdict(int))
        for s in V['facil']:
            if t in s['tareas']:
                for k, d in s['tareas'][t]['evol'].items():
                    for g, v in d.items():
                        ev[k][g] += v
        ks = sorted(ev)
        txt = []
        for g in GRUPOS:
            pts = ' '.join(f"({k * TRAMO + TRAMO / 2:g},{(ev[k][g] * 100 / (sum(ev[k].values()) or 1)):.1f})" for k in ks)
            txt.append(f"\\addplot coordinates {{{pts}}};")
        escribir(f'evolucion_{t}.tex', '\n'.join(txt) + '\n')
        escribir(f'evolucion_{t}_max.tex', f"\\def\\xmax{'ABC'[int(t[1]) - 1]}{{{(max(ks) + 1) * TRAMO if ks else TRAMO}}}\n")
    print('Datos generados en', SALIDA, '·', n_facil, 'sesiones de la versión fácil,', len(V['anterior']), 'de la anterior')


if __name__ == '__main__':
    main()
