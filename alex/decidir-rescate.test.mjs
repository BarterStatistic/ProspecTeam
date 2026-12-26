import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('./decidir-rescate.js', import.meta.url), 'utf8').split('// --- n8n ---')[0];
const decidir = new Function(src + '\nreturn decidir;')();
const plan = { crm: { etapa: 'documentacion' }, nota: 'n', confirmador: 'c', aviso: { tipo: 'tramite' } };
const nota = (tipo, seg) => [{ private: true, content: `Aviso enviado al vendedor por Telegram (${tipo}) - X`, created_at: 100000 - seg }];
test('sin nada hecho, todo sale', () => assert.deepEqual(decidir(plan, [], [], 100000), plan));
test('no repite lo que sí ejecutó', () => assert.deepEqual(decidir(plan, ['Avisar_vendedor', 'CRM_Chatwoot'], [], 100000), { ...plan, crm: null, aviso: null }));
test('trámite ya avisado: solo CRM', () => assert.deepEqual(decidir(plan, [], nota('tramite', 3600), 100000), { ...plan, nota: null, confirmador: null, aviso: null }));
test('aviso viejo o de otro tipo no bloquea', () => {
  assert.ok(decidir(plan, [], nota('tramite', 90000), 100000).aviso);
  assert.ok(decidir(plan, [], nota('cita', 60), 100000).aviso);
});
