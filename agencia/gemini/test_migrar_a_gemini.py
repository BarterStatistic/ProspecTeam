"""Pruebas: python3 -m unittest agencia/gemini/test_migrar_a_gemini.py"""
import copy
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import migrar_a_gemini as m  # noqa: E402

OPENAI = {'httpHeaderAuth': {'id': 'x', 'name': 'OpenAI'}}


def flujo():
    """Forma de los flujos de la agencia antes de la migración."""
    return {
        'name': 'Prueba',
        'nodes': [
            {'name': 'Inicio', 'type': 'n8n-nodes-base.manualTrigger', 'typeVersion': 1, 'position': [0, 0], 'parameters': {}},
            {'name': 'Analista', 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.2, 'position': [200, 0],
             'onError': 'continueRegularOutput', 'credentials': OPENAI,
             'parameters': {'method': 'POST', 'url': 'https://api.openai.com/v1/responses',
                            'jsonBody': '={{ JSON.stringify($json.cuerpo) }}', 'options': {'timeout': 240000}}},
            {'name': 'Buscar', 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.2, 'position': [400, 0],
             'parameters': {'url': 'https://api.openai.com/v1/responses',
                            'jsonBody': '={{ JSON.stringify({ model: "gpt-5.4-mini", tools: [{ type: "web_search" }], input: "hola" }) }}'}},
            {'name': 'Voz', 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.2, 'position': [600, 0],
             'parameters': {'url': 'https://api.openai.com/v1/audio/speech',
                            'jsonBody': "={{ JSON.stringify({ model: 'gpt-4o-mini-tts', input: $json.guion, instructions: 'Tranquilo' }) }}"}},
            {'name': 'Enviar', 'type': 'n8n-nodes-base.telegram', 'typeVersion': 1.2, 'position': [800, 0], 'parameters': {}},
            {'name': 'Modelo', 'type': '@n8n/n8n-nodes-langchain.lmChatOpenAi', 'typeVersion': 1.3, 'position': [0, 400],
             'parameters': {'model': {'__rl': True, 'mode': 'list', 'value': 'gpt-5-mini'}}},
            {'name': 'Transcribir', 'type': '@n8n/n8n-nodes-langchain.openAi', 'typeVersion': 1.8, 'position': [0, 600],
             'parameters': {'resource': 'audio', 'operation': 'transcribe', 'binaryPropertyName': 'audio.ogg'}},
            {'name': 'Embeddings', 'type': '@n8n/n8n-nodes-langchain.embeddingsOpenAi', 'typeVersion': 1.2,
             'position': [0, 800], 'parameters': {}},
            {'name': 'Raro', 'type': 'n8n-nodes-base.httpRequest', 'typeVersion': 4.2, 'position': [0, 1000],
             'parameters': {'url': 'https://api.openai.com/v1/responses', 'jsonBody': '{"model": "gpt-5"}'}},
        ],
        'connections': {
            'Inicio': {'main': [[{'node': 'Analista', 'type': 'main', 'index': 0}]]},
            'Analista': {'main': [[{'node': 'Buscar', 'type': 'main', 'index': 0}]]},
            'Buscar': {'main': [[{'node': 'Voz', 'type': 'main', 'index': 0}]]},
            'Voz': {'main': [[{'node': 'Enviar', 'type': 'main', 'index': 0}]]},
        },
    }


def nodo(wf, nombre):
    return next(n for n in wf['nodes'] if n['name'] == nombre)


class Migrar(unittest.TestCase):
    def setUp(self):
        self.wf = flujo()
        self.cambios, self.revisar = m.migrar(self.wf)

    def test_cadena_de_tres_nodos_conserva_el_nombre(self):
        con = self.wf['connections']
        self.assertEqual(con['Inicio']['main'][0][0]['node'], 'Analista (a Gemini)')
        self.assertEqual(con['Analista (a Gemini)']['main'][0][0]['node'], 'Analista (Gemini)')
        self.assertEqual(con['Analista (Gemini)']['main'][0][0]['node'], 'Analista')
        self.assertEqual(con['Analista']['main'][0][0]['node'], 'Buscar (a Gemini)')
        self.assertEqual(nodo(self.wf, 'Analista')['type'], 'n8n-nodes-base.code')
        g = nodo(self.wf, 'Analista (Gemini)')
        self.assertEqual(g['credentials'], m.CRED_GEMINI)
        self.assertEqual(g['parameters']['options']['timeout'], 240000)
        self.assertEqual(g['onError'], 'continueRegularOutput')
        self.assertIn('JSON.stringify($json.cuerpo)', nodo(self.wf, 'Analista (a Gemini)')['parameters']['jsCode'])

    def test_busqueda_web_agrega_fuentes(self):
        self.assertIn('AGREGAR_FUENTES = true', nodo(self.wf, 'Buscar')['parameters']['jsCode'])
        self.assertIn('AGREGAR_FUENTES = false', nodo(self.wf, 'Analista')['parameters']['jsCode'])

    def test_voz_a_gemini_tts_en_wav(self):
        a = nodo(self.wf, 'Voz (a Gemini)')['parameters']['jsCode']
        self.assertIn(m.MODELO_TTS, a)
        self.assertIn("$json.guion", a)
        self.assertIn('RIFF', nodo(self.wf, 'Voz')['parameters']['jsCode'])
        self.assertEqual(self.wf['connections']['Voz']['main'][0][0]['node'], 'Enviar')

    def test_modelo_de_chat_y_transcripcion(self):
        self.assertEqual(nodo(self.wf, 'Modelo')['parameters']['modelName'], 'models/gemini-3.5-flash-lite')
        t = nodo(self.wf, 'Transcribir')
        self.assertEqual(t['type'], '@n8n/n8n-nodes-langchain.googleGemini')
        self.assertEqual(t['parameters']['binaryPropertyName'], 'audio.ogg')

    def test_embeddings_no_se_tocan_y_lo_raro_se_reporta(self):
        self.assertEqual(nodo(self.wf, 'Embeddings')['type'], '@n8n/n8n-nodes-langchain.embeddingsOpenAi')
        self.assertTrue(any('Raro' in r for r in self.revisar))
        self.assertFalse(any('Embeddings' in r for r in self.revisar))

    def test_idempotente(self):
        antes = json.dumps(self.wf, sort_keys=True)
        cambios, _ = m.migrar(self.wf)
        self.assertEqual(cambios, [])
        self.assertEqual(json.dumps(self.wf, sort_keys=True), antes)

    def test_mapa_de_modelos(self):
        self.assertEqual(m.modelo_gemini('gpt-5.4'), 'gemini-3.6-flash')
        self.assertEqual(m.modelo_gemini('gpt-5.4-mini'), 'gemini-3.5-flash-lite')
        self.assertEqual(m.modelo_gemini('gpt-4o'), 'gemini-3.6-flash')
        self.assertEqual(m.modelo_gemini('gemini-3.6-flash'), 'gemini-3.6-flash')


@unittest.skipUnless(shutil.which('node'), 'sin node')
class JavaScriptValido(unittest.TestCase):
    def test_el_codigo_generado_compila(self):
        wf = flujo()
        m.migrar(wf)
        for n in wf['nodes']:
            if n['type'] != 'n8n-nodes-base.code':
                continue
            js = '(async function () {\n' + n['parameters']['jsCode'] + '\n})'
            with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False) as f:
                f.write(js)
            r = subprocess.run(['node', '--check', f.name], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, n['name'] + ': ' + r.stderr)


if __name__ == '__main__':
    unittest.main()
