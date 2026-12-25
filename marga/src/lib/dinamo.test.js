import { describe, expect, it } from 'vitest';
import { comentariosBNC, estadoEnVivo, lecturaTarjeta, maquinasVivas, proximaLectura, resumen, resumirDetalle, tituloCorto, ultimoComentarioCC } from './dinamo.js';

const AHORA = Date.parse('2026-11-05T18:00:00Z');
const hace = (min) => new Date(AHORA - min * 60000).toISOString();

describe('dinamo', () => {
  it('resumen: prioridad rechazado > autorizado > corrección > proceso', () => {
    const etapas = (o) => ({ etapas: { Captura: { icono: 'ok' }, DOC: { icono: 'ok' }, ...o } });
    expect(resumen(etapas({ BNC: { icono: 'p' } })).estado).toBe('proceso');
    expect(resumen(etapas({ BNC: { icono: 'na' } })).estado).toBe('correccion');
    expect(resumen(etapas({ BNC: { icono: 'cancelado' } })).estado).toBe('rechazado');
  });

  it('solo cuentan las máquinas activas con latido reciente', () => {
    const panel = {
      agentes: [
        { activo: true, ultimo_latido: hace(1) },
        { activo: true, ultimo_latido: hace(10) },
        { activo: false, ultimo_latido: hace(1) },
      ],
    };
    expect(maquinasVivas(panel, AHORA)).toHaveLength(1);
  });

  it('estado en vivo', () => {
    const agentes = [{ activo: true, ultimo_latido: hace(1) }, { activo: true, ultimo_latido: hace(0) }];
    expect(estadoEnVivo(null, AHORA).tono).toBe('apagado');
    expect(estadoEnVivo({ estado: { ultima_sync: hace(5) }, agentes }, AHORA).texto).toBe('En vivo · hace 5 min · 2 máquinas');
    expect(estadoEnVivo({ estado: { solicitud_desde: hace(0) }, agentes }, AHORA).tono).toBe('leyendo');
    expect(estadoEnVivo({ estado: { tipo_error: 'login', ultimo_error: 'x' }, agentes }, AHORA).texto).toMatch(/contraseña/);
    expect(estadoEnVivo({ estado: { ultima_sync: hace(5) }, agentes: [] }, AHORA).tono).toBe('apagado');
    // Si la lectura falla, dice de cuándo son los datos; si va bien, no hace falta.
    expect(estadoEnVivo({ estado: { ultimo_error: '404', ultima_sync: hace(13 * 1440) }, agentes }, AHORA).corto).toMatch(/^23 oct/);
    expect(estadoEnVivo({ estado: { ultima_sync: hace(5) }, agentes }, AHORA).corto).toBeUndefined();
  });

  it('próxima lectura = última + intervalo', () => {
    expect(proximaLectura({ ultima_sync: hace(10), intervalo_min: 30 })).toBe(hace(-20));
    expect(proximaLectura({})).toBeNull();
  });
});

// Textos inventados con el formato real de Dinamo.
const BNC = '-(ANALISTA.UNO) 03\n11\n2026|10:05SE REVISA BURO\n-(ANALISTA.DOS) 04\n11\n2026|9:5FALTA COMPROBANTE DE DOMICILIO';
const CC = '(EJECUTIVA UNO)-> NO CONTESTA, PEDIR OTRO NUMERO 844-5550101. 04/11/2026 12:3:09';
const etapas = (o) => ({ Captura: { icono: 'ok' }, DOC: { icono: 'ok' }, BNC: { icono: 'ok' }, VF: { icono: 'p' }, CC: { icono: 'p' }, EC: { icono: 'p' }, Aut: { icono: 'p' }, ...o });

describe('lo que la tarjeta dice de Dinamo', () => {
  it('Buró: une la fecha partida y el último es el más nuevo', () => {
    const c = comentariosBNC(BNC);
    expect(c.map((x) => x.texto)).toEqual(['Se revisa buro', 'Falta comprobante de domicilio']);
    expect(c[1].fecha).toBe(new Date(2026, 10, 4, 9, 5).getTime());
  });
  it('Call center: sin usuario ni teléfono de la referencia', () => {
    expect(ultimoComentarioCC(CC)).toEqual({ nota: 'No contesta, pedir otro numero.', fecha: new Date(2026, 10, 4, 12, 3).getTime() });
    expect(ultimoComentarioCC('(EJECUTIVA)-> . 04/11/2026 12:03:09').nota).toBe('');
    expect(ultimoComentarioCC('SIN FECHA')).toEqual({ nota: 'Sin fecha', fecha: null });
    expect(ultimoComentarioCC(CC + '\n(OTRA)-> YA CONTESTO 05/11/2026 08:00:00').nota).toBe('Ya contesto');
  });
  it('títulos cortos', () => {
    expect(tituloCorto('REFERENCIAS PERSONALES O FAMILIARES 2')).toBe('Referencia 2');
    expect(tituloCorto('DATOS PERSONALES DEL CLIENTE')).toBe('Datos del cliente');
  });
  it('corrección: dice qué dato y qué se comentó', () => {
    const datos = { cc: { bloques: [{ titulo: 'DATOS PERSONALES DEL CLIENTE', estatus: 'AUTORIZADO', comentarios: '' }, { titulo: 'REFERENCIAS PERSONALES O FAMILIARES 2', estatus: 'CORREGIR INFO.', comentarios: CC }] } };
    const l = lecturaTarjeta({ etapas: etapas({ CC: { icono: 'na' } }), resumenDetalle: resumirDetalle(datos) });
    expect(l.titulo).toBe('Corregir en Call center');
    expect(l.pendientes).toHaveLength(1);
    expect(l.pendientes[0]).toMatchObject({ que: 'Referencia 2', nota: 'No contesta, pedir otro numero.' });
  });
  it('si Dinamo no explica, lo dice en vez de inventar', () => {
    const l = lecturaTarjeta({ etapas: etapas({ Captura: { icono: 'na' } }) });
    expect(l).toMatchObject({ titulo: 'Corregir en Captura', estado: 'correccion' });
    expect(l.pendientes[0]).toMatchObject({ que: null, nota: 'Dinamo no dice qué dato; revísalo en la intranet.' });
  });
  it('no pide corregir lo que Dinamo ya autorizó', () => {
    const resumenDetalle = { pendientes: [{ etapa: 'CC', que: 'Referencia 2', nota: 'No contesta', fecha: 1, rechazo: false }] };
    expect(lecturaTarjeta({ etapas: etapas({ CC: { icono: 'ok' } }), resumenDetalle }).pendientes).toEqual([]);
  });
  it('sin resumen del servidor manda al detalle, no a la intranet', () => {
    const cc = { etapas: etapas({ CC: { icono: 'na' } }) };
    expect(lecturaTarjeta(cc).pendientes[0].nota).toBe('Toca para ver el motivo.');
    expect(lecturaTarjeta({ ...cc, resumenDetalle: resumirDetalle({}) }).pendientes[0].nota).toMatch(/^Dinamo no dice/);
  });
  it('Buró por corregir muestra el último comentario del analista', () => {
    const l = lecturaTarjeta({ etapas: etapas({ BNC: { icono: 'na' } }), resumenDetalle: resumirDetalle({ bnc: { comentarios: BNC } }) });
    expect(l.pendientes[0].nota).toBe('Falta comprobante de domicilio');
  });
  it('el rechazo va antes que las correcciones', () => {
    const datos = { vf: { visitas: [{ titulo: 'DATOS DEL CLIENTE', estatus: 'NO RECOMENDADA', historial: [{ fecha: '04/11/2026 10:00:00', comentario: 'NO VIVE AHI' }] }] } };
    const l = lecturaTarjeta({ etapas: etapas({ VF: { icono: 'rechazado' }, Captura: { icono: 'na' } }), resumenDetalle: resumirDetalle(datos) });
    expect(l.titulo).toBe('Rechazado en Verificación física');
    expect(l.pendientes.map((p) => p.rechazo)).toEqual([true, false]);
    expect(l.pendientes[0].nota).toBe('No vive ahi');
  });
  it('sin detalle ni pendientes no truena', () => {
    expect(lecturaTarjeta({ etapas: etapas() })).toMatchObject({ estado: 'proceso', pendientes: [], movimientos: [] });
    expect(resumirDetalle(undefined)).toEqual({ pendientes: [], movimientos: [], buro: null });
  });
});
