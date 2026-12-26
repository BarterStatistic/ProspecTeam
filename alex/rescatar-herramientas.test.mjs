import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('./rescatar-herramientas.js', import.meta.url), 'utf8').split('// --- n8n ---')[0];
const rescatar = new Function(src + '\nreturn rescatar;')();
const r = (t) => rescatar(t, '2026-12-25', '12:00');

test('trámite completo en varios bloques', () => {
  const x = r('\n*Confirmador de citas: Tramite Digital Iniciado, Nombre: Ana Paz, Asesor: X*\n\n*Nota privada: RESUMEN DEL CLIENTE\nNombre: Ana Paz\nMoto de interes: R2\nNotas: Asesor: X*\n\n*CRM Chatwoot: etapa: documentacion, compra: credito, alertas: , nombre_completo: Ana Paz, requisitos: cumple, notas: Asesor: X*\n\n*Avisar vendedor: tipo: tramite, motivo: , fecha: , hora: , moto: *');
  assert.deepEqual(x.crm, { etapa: 'documentacion', compra: 'credito', alertas: '', nombre_completo: 'Ana Paz', requisitos: 'cumple', notas: 'Asesor: X' });
  assert.equal(x.nota, 'RESUMEN DEL CLIENTE\nNombre: Ana Paz\nMoto de interes: R2\nNotas: Asesor: X');
  assert.match(x.confirmador, /^Tramite Digital Iniciado, Nombre: Ana Paz/);
  assert.deepEqual(x.aviso, { tipo: 'tramite', motivo: '', fecha: '', hora: '', moto: '' });
});
test('formato con paréntesis y comillas', () => {
  const x = r('* CRM Chatwoot: (etapa: documentacion, documentos: "INE frente", proximo_paso: "Esperar")\n* Confirmador de citas:\nTramite Digital Iniciado\nNombre: S\n* Nota privada:\nRESUMEN DEL CLIENTE\nNombre: S\n* Avisar vendedor: (tipo: tramite, motivo: "")');
  assert.deepEqual(x.crm, { etapa: 'documentacion', documentos: 'INE frente', proximo_paso: 'Esperar' });
  assert.equal(x.confirmador, 'Tramite Digital Iniciado\nNombre: S');
  assert.equal(x.nota, 'RESUMEN DEL CLIENTE\nNombre: S');
  assert.equal(x.aviso.tipo, 'tramite'); assert.equal(x.aviso.motivo, '');
});
test('signo igual conserva comas de los montos y no inventa aviso', () => {
  const x = r('*CRM Chatwoot: etapa=calificado, enganche=$1,570, pago_cotizado=$1,208 quincenal a 72 quincenas, notas=Asesor: X.*');
  assert.equal(x.crm.enganche, '$1,570'); assert.equal(x.crm.pago_cotizado, '$1,208 quincenal a 72 quincenas');
  assert.equal(x.aviso, null); assert.equal(x.nota, null); assert.equal(x.confirmador, null);
});
test('JSON', () => assert.deepEqual(r('* CRM: {etapa: "catalogo", "compra": "sin_definir", alertas: ""}').crm, { etapa: 'catalogo', compra: 'sin_definir', alertas: '' }));
test('lista suelta', () => assert.deepEqual(r('*(Guardando)*\n\n*Nombre: X\n*Moto: Custom 150\n*Etapa: cotizado\n*Proximo paso: saber ingresos*').crm, { nombre_completo: 'X', moto_interes: 'Custom 150', etapa: 'cotizado', proximo_paso: 'saber ingresos' }));
test('cita válida, pasada y con hora vencida', () => {
  const c = (f, h) => r(`*Avisar vendedor: tipo: cita, motivo: , fecha: ${f}, hora: ${h}, moto: Rayo 175*`).aviso;
  assert.deepEqual(c('2026-12-28', '16:30'), { tipo: 'cita', motivo: '', fecha: '2026-12-28', hora: '16:30', moto: 'Rayo 175' });
  assert.equal(c('2026-12-20', '16:30').fecha, ''); assert.match(c('2026-12-20', '16:30').motivo, /2026-12-20 16:30/);
  assert.equal(c('2026-12-25', '09:00').fecha, ''); assert.equal(c('mañana', '').fecha, '');
});
test('aviso deducido', () => {
  assert.equal(r('*Confirmador de citas: Solicitud de Cita\nNombre: X*').aviso.tipo, 'cita');
  assert.equal(r('*CRM Chatwoot: alertas: requiere_accion, descripcion: Pide persona*').aviso.tipo, 'urgente');
  assert.equal(r('*Avisar vendedor: tipo: no_cumple, motivo: 19 años*').aviso.tipo, 'no_cumple');
});
test('nada', () => assert.deepEqual(r(''), { crm: null, confirmador: null, nota: null, aviso: null }));
test('conserva el paréntesis de cierre', () => assert.equal(r('*CRM Chatwoot: etapa: catalogo, notas: Asesor: Por asignar (fuera de horario)*').crm.notas, 'Asesor: Por asignar (fuera de horario)'));
