#!/usr/bin/env python3
"""Migra flujos de n8n de OpenAI a Gemini. Idempotente: correrlo dos veces no cambia nada.

Reconstruido el 2026-12-06 a partir de los flujos que ya corren con Gemini en el n8n
de ProspecTeam (el original del 2026-12-05 se perdió con su contenedor). Las plantillas
de `plantillas/` son copia literal de los nodos en producción.

Qué cambia en cada flujo:
  1. Nodo HTTP a api.openai.com/v1/responses o /v1/chat/completions  ->  tres nodos:
       "X (a Gemini)"  Code: traduce el pedido de OpenAI a generateContent (traductor.js)
       "X (Gemini)"    HTTP: POST a Gemini con la credencial googlePalmApi
       "X"             Code: devuelve la respuesta con la forma de OpenAI (adaptador.js)
     El último conserva el nombre, así los nodos que leen $('X') siguen igual.
     Si el pedido trae la herramienta web_search, el adaptador agrega las fuentes.
  2. Nodo HTTP a api.openai.com/v1/audio/speech  ->  Gemini TTS (voz Sulafat), audio WAV.
  3. lmChatOpenAi  ->  lmChatGoogleGemini (gpt-5*/4o/4.1 -> 3.6 Flash; mini/nano -> 3.5 Flash-Lite).
  4. Nodo OpenAI de transcripción (audio/transcribe)  ->  Google Gemini audio/transcribe.
  Los embeddings de OpenAI (búsqueda en el manual de ALEX) NO se tocan.

Uso:
  python3 migrar_a_gemini.py flujo.json -o flujo-gemini.json      # archivo exportado
  N8N_URL=https://... N8N_API_KEY=... python3 migrar_a_gemini.py --id k6X91vXZqLguv4Cg [--aplicar]
Sin --aplicar solo muestra el reporte. Lo que el script no sabe migrar sale como "REVISAR A MANO".
"""
import argparse
import copy
import json
import os
import re
import sys
import urllib.request
import uuid
from pathlib import Path

PLANTILLAS = Path(__file__).with_name('plantillas')
CRED_GEMINI = {'googlePalmApi': {'id': 'vWjZXf7qPips6QzB', 'name': 'Google Gemini(PaLM) Api account'}}
MODELO_TTS = 'gemini-3.8-flash-lite-tts'
MODELO_TRANSCRIBIR = 'models/gemini-3.5-flash-lite'


def plantilla(nombre):
    return (PLANTILLAS / nombre).read_text(encoding='utf-8')


def modelo_gemini(m):
    """Misma regla que modeloGemini() de traductor.js."""
    m = str(m or '')
    if m.startswith('gemini') or m.startswith('models/gemini'):
        return m
    if re.search(r'mini|nano', m):
        return 'gemini-3.5-flash-lite'
    if re.match(r'(gpt-5|gpt-4\.1|gpt-4o|o\d)', m):
        return 'gemini-3.6-flash'
    return 'gemini-3.5-flash-lite'


def _url(n):
    return str(n.get('parameters', {}).get('url', ''))


def _expresion_cuerpo(n):
    """Devuelve la expresión JS del cuerpo, o None si no es de la forma ={{ expr }}."""
    p = n.get('parameters', {})
    cuerpo = p.get('jsonBody') or p.get('body') or ''
    m = re.fullmatch(r'\s*=\s*\{\{\s*(.*?)\s*\}\}\s*', str(cuerpo), re.S)
    return m.group(1) if m else None


def _nodo(nombre, tipo, version, pos, parametros, extra=None):
    n = {'id': str(uuid.uuid4()), 'name': nombre, 'type': tipo, 'typeVersion': version,
         'position': pos, 'parameters': parametros}
    n.update(extra or {})
    return n


def _http_gemini(nombre, pos, timeout, ajustes):
    return _nodo(nombre, 'n8n-nodes-base.httpRequest', 4.2, pos, {
        'method': 'POST', 'url': '={{ $json.url }}', 'authentication': 'predefinedCredentialType',
        'nodeCredentialType': 'googlePalmApi', 'sendBody': True, 'specifyBody': 'json',
        'jsonBody': '={{ JSON.stringify($json.cuerpo) }}', 'options': {'timeout': timeout}},
        dict(ajustes, credentials=copy.deepcopy(CRED_GEMINI)))


def _codigo(nombre, pos, js, ajustes):
    return _nodo(nombre, 'n8n-nodes-base.code', 2, pos, {'mode': 'runOnceForEachItem', 'jsCode': js}, ajustes)


def _redirigir_entradas(conexiones, viejo, nuevo):
    for fuente, tipos in conexiones.items():
        for salidas in tipos.values():
            for salida in salidas:
                for c in salida or []:
                    if c.get('node') == viejo:
                        c['node'] = nuevo


def _dividir(wf, n, js_traductor, js_respuesta, timeout):
    """Cambia el nodo n por la cadena (a Gemini) -> (Gemini) -> n (mismo nombre)."""
    nombre, (x, y) = n['name'], n.get('position', [0, 0])
    ajustes = {k: n[k] for k in ('onError', 'retryOnFail', 'maxTries', 'waitBetweenTries', 'executeOnce') if k in n}
    a = _codigo(nombre + ' (a Gemini)', [x, y - 200], js_traductor, ajustes)
    g = _http_gemini(nombre + ' (Gemini)', [x, y], timeout, ajustes)
    r = _codigo(nombre, [x, y + 200], js_respuesta, {k: v for k, v in ajustes.items() if k == 'onError'})
    wf['nodes'] = [m for m in wf['nodes'] if m is not n] + [a, g, r]
    con = wf.setdefault('connections', {})
    _redirigir_entradas(con, nombre, a['name'])
    con[a['name']] = {'main': [[{'node': g['name'], 'type': 'main', 'index': 0}]]}
    con[g['name']] = {'main': [[{'node': nombre, 'type': 'main', 'index': 0}]]}
    # las salidas de "X" se quedan como estaban (mismo nombre)


def migrar(wf):
    """Migra el flujo en sitio. Regresa (cambios, revisar)."""
    cambios, revisar = [], []
    nombres = {n['name'] for n in wf.get('nodes', [])}
    for n in list(wf.get('nodes', [])):
        t, p, nombre = n.get('type', ''), n.get('parameters', {}), n['name']
        if nombre + ' (a Gemini)' in nombres:
            continue  # ya migrado
        url = _url(n)

        if t == 'n8n-nodes-base.httpRequest' and 'api.openai.com/v1/audio/speech' in url:
            expr = _expresion_cuerpo(n)
            if expr is None:
                revisar.append(f'{nombre}: voz de OpenAI con cuerpo que no es ={{{{ expr }}}}')
                continue
            js = plantilla('traductor.js') + '\nconst original = (' + expr + ');\n\n' + plantilla('tts.js')
            _dividir(wf, n, js, '\n' + plantilla('wav.js'), 180000)
            cambios.append(f'{nombre}: voz -> Gemini TTS ({MODELO_TTS}, WAV). Revisa que Telegram mande .wav')
        elif t == 'n8n-nodes-base.httpRequest' and re.search(r'api\.openai\.com/v1/(responses|chat/completions)', url):
            expr = _expresion_cuerpo(n)
            if expr is None:
                revisar.append(f'{nombre}: llamada a OpenAI con cuerpo que no es ={{{{ expr }}}}')
                continue
            js = (plantilla('traductor.js') + '\nconst original = (' + expr + ');\n'
                  "const o = typeof original === 'string' ? JSON.parse(original) : original;\n"
                  'return { json: await aGemini(o, this.helpers) };\n')
            fuentes = 'web_search' in json.dumps(p)
            _dividir(wf, n, js, plantilla('adaptador.js').replace('__FUENTES__', 'true' if fuentes else 'false'),
                     int(p.get('options', {}).get('timeout') or 120000))
            cambios.append(f'{nombre}: OpenAI -> Gemini' + (' (con búsqueda de Google)' if fuentes else ''))
        elif t == '@n8n/n8n-nodes-langchain.lmChatOpenAi':
            m = p.get('model')
            viejo = m.get('value') if isinstance(m, dict) else m
            n.update(type='@n8n/n8n-nodes-langchain.lmChatGoogleGemini', typeVersion=1.2,
                     parameters={'modelName': 'models/' + modelo_gemini(viejo).replace('models/', ''), 'options': {}},
                     credentials=copy.deepcopy(CRED_GEMINI))
            cambios.append(f'{nombre}: {viejo} -> {n["parameters"]["modelName"]}')
        elif t == '@n8n/n8n-nodes-langchain.openAi' and p.get('resource') == 'audio' and p.get('operation') == 'transcribe':
            n.update(type='@n8n/n8n-nodes-langchain.googleGemini', typeVersion=1.2,
                     parameters={'resource': 'audio', 'operation': 'transcribe', 'inputType': 'binary',
                                 'binaryPropertyName': p.get('binaryPropertyName', 'data'), 'options': {},
                                 'modelId': {'__rl': True, 'mode': 'id', 'value': MODELO_TRANSCRIBIR}},
                     credentials=copy.deepcopy(CRED_GEMINI))
            hijos = [c['node'] for s in wf.get('connections', {}).get(nombre, {}).get('main', []) for c in (s or [])]
            cambios.append(f'{nombre}: transcripción -> Gemini. El texto puede venir en content.parts: revisa {hijos}')
        elif 'api.openai.com' in url or t.startswith('@n8n/n8n-nodes-langchain.openAi') or t == '@n8n/n8n-nodes-langchain.lmOpenAi':
            revisar.append(f'{nombre} ({t}): uso de OpenAI que el script no migra')
    return cambios, revisar


def _api(metodo, ruta, cuerpo=None):
    base, clave = os.environ['N8N_URL'].rstrip('/'), os.environ['N8N_API_KEY']
    req = urllib.request.Request(base + '/api/v1' + ruta, method=metodo,
                                 data=json.dumps(cuerpo).encode() if cuerpo is not None else None,
                                 headers={'X-N8N-API-KEY': clave, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('archivo', nargs='?', help='flujo exportado de n8n (JSON)')
    ap.add_argument('-o', '--salida', help='dónde escribir el flujo migrado')
    ap.add_argument('--id', help='id del flujo en n8n (usa N8N_URL y N8N_API_KEY)')
    ap.add_argument('--aplicar', action='store_true', help='con --id: guarda el flujo migrado en n8n')
    a = ap.parse_args()
    if not a.archivo and not a.id:
        ap.error('pasa un archivo o --id')

    wf = _api('GET', '/workflows/' + a.id) if a.id else json.loads(Path(a.archivo).read_text(encoding='utf-8'))
    wf = wf.get('workflow', wf)
    cambios, revisar = migrar(wf)
    print(f"## {wf.get('name', '?')}")
    for c in cambios or ['(nada que migrar)']:
        print('  -', c)
    for r in revisar:
        print('  - REVISAR A MANO:', r)

    if a.salida:
        Path(a.salida).write_text(json.dumps(wf, ensure_ascii=False, indent=2), encoding='utf-8')
    if a.id and a.aplicar and cambios:
        _api('PUT', '/workflows/' + a.id, {k: wf[k] for k in ('name', 'nodes', 'connections', 'settings') if k in wf})
        print('  guardado en n8n; publícalo desde n8n para que entre a producción')
    return 1 if revisar else 0


if __name__ == '__main__':
    sys.exit(main())
