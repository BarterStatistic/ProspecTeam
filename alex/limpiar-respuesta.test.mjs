import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('./limpiar-respuesta.js', import.meta.url), 'utf8').split('// --- n8n ---')[0];
const completo = new Function(src + '\nreturn limpiar;')();
const limpiar = (t) => completo(t).output;
const OK = '¿En qué municipio vives?';
const casos = {
  'CRM al final con br': OK + '\n\n<br>\n\n*CRM Chatwoot: etapa: calificado, compra: credito*',
  'CRM con signo igual': OK + '\n\n*CRM Chatwoot: etapa=calificado, perfil=motonomina*',
  'CRM en JSON': OK + '\n\n* CRM: {etapa: "catalogo", compra: "sin_definir"}',
  'misma línea': OK + ' *CRM_Chatwoot(etapa="cotizado")*',
  'varias herramientas': OK + '\n\n*Confirmador de citas: Tramite Digital Iniciado, Nombre: X*\n\n*Nota privada: RESUMEN\nNombre: X\n\nTelefono: 1*\n\n*Avisar vendedor: tipo: tramite*',
  'lista de campos sin nombre de herramienta': OK + '\n\n*(Guardando tu interés en la Custom 150)*\n\n*Nombre: X\n*Moto: Custom 150\n*Etapa: cotizado\n*Temperatura: tibio*',
};
for (const [n, t] of Object.entries(casos)) test(n, () => assert.equal(limpiar(t), OK));
test('todo interno: frase neutra', () => assert.match(limpiar('*CRM Chatwoot: etapa: cotizado*'), /^Gracias/));
test('vacío sigue vacío', () => assert.equal(limpiar(''), ''));
test('no toca una cotización ni los requisitos', () => {
  const q = '* Nombre: Rayo 175\n* Enganche aproximado: $2,262\n* Pago quincenal aproximado: $1,740\n\nRequisitos: INE vigente. La compra: de contado o a crédito.\n\nLa registro en el sistema (registrando tu INE) y listo.';
  assert.equal(limpiar(q), q);
});
test('entrega aparte lo interno', () => {
  assert.match(completo(casos['CRM al final con br']).interno, /^\*CRM Chatwoot/);
  assert.equal(completo(OK).interno, '');
});
