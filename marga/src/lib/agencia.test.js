import { describe, it, expect, beforeEach } from 'vitest';
import {
  antesDespues, cargarBandeja, contarPendientes, decidir, demoBandeja, normalizarBandeja, quitarDecidida, reiniciarDemo,
} from './agencia.js';

// Forma real de agencia_por_decidir() (sql/043), recortada
const REAL = {
  generado: '2026-11-15T07:10:00Z',
  ideas: [{ id: 161, tipo: 'imagen', modelo: 'R4', titulo: 'T', texto: 'x', razon: 'r', angulo: 'a', creado_en: '2026-11-15T13:00:00Z' }],
  piezas: [{ id: 158, version: 2, estado: 'en_revision', tipo: 'imagen', modelo: 'FT', titulo: 'P', texto: 'y', archivo_drive_id: 'abc', en_revision_desde: '2026-11-15T10:00:00Z' }],
  propuestas: [{ id: 61, titulo: 'Subir', detalle: 'd', involucra_dinero: true, accion_meta: { campo: 'daily_budget', antes: 15000, valor: 25000 } }],
  campanas: [{ id: 9, nombre: 'Aguinaldo', desde: '2026-12-01', hasta: '2026-12-24', mensaje_clave: 'm', piezas_meta: 3 }],
  cuentas: [{ username: 'motos', tipo: 'competencia' }],
  comentarios: [{ comment_id: '1_2', texto: '¿Precio?', clase: 'compra', respuesta: 'Hola' }],
  acciones: [{ id: 12, tipo: 'mover_tarjeta', resumen: 'Mover a Juan de procesos a ventas\nYa pagó', parametros: { cliente_id: 'c1', seccion: 'ventas' }, creado_en: '2026-12-04T15:00:00Z' }],
  decididas_hoy: [
    { tipo: 'propuesta', id: '60', titulo: 'x', estado: 'aprobada', desde: 'telegram', cuando: '2026-11-15T12:00:00Z' },
    { tipo: 'accion', id: '11', titulo: 'Pasar a Ana de nadie a Emmanuel Bernal', estado: 'ejecutada', desde: 'telegram', cuando: '2026-12-04T14:00:00Z' },
  ],
};

describe('normalizarBandeja', () => {
  it('da forma estable y cuenta lo pendiente', () => {
    const b = normalizarBandeja(REAL);
    expect(b.ideas[0].id).toBe('161');
    expect(b.piezas[0]).toMatchObject({ version: 2, archivo: 'abc' });
    expect(b.propuestas[0].cambio).toEqual({ que: 'Presupuesto diario', antes: '$150/día', despues: '$250/día' });
    expect(b.cuentas[0].id).toBe('motos');
    expect(b.decididasHoy[0].desde).toBe('telegram');
    expect(b.acciones[0]).toMatchObject({ id: '12', clase: 'mover_tarjeta', titulo: 'Mover a Juan de procesos a ventas', detalle: 'Ya pagó' });
    expect(b.decididasHoy[1]).toMatchObject({ tipo: 'accion', estado: 'ejecutada' });
    expect(contarPendientes(b)).toBe(7);
    expect(normalizarBandeja(null)).toBeNull();
    expect(normalizarBandeja({}).ideas).toEqual([]);
  });
});

describe('antesDespues', () => {
  it('presupuesto, estado y acciones avanzadas', () => {
    expect(antesDespues({ campo: 'status', valor: 'PAUSED' })).toEqual({ que: 'Estado', antes: 'el actual', despues: 'En pausa' });
    expect(antesDespues({ tipo: 'agregar_anuncio', anuncio: { nombre: 'Reel' } })).toEqual({ que: 'Agregar un anuncio', antes: null, despues: 'Reel' });
    expect(antesDespues(null)).toBeNull();
  });
});

describe('quitarDecidida', () => {
  it('la tarjeta se va y aparece en decididas hoy; programar deja la pieza', () => {
    const b = normalizarBandeja(REAL);
    const b2 = quitarDecidida(b, { tipo: 'idea', id: '161', accion: 'autorizar', ahora: 1 });
    expect(b2.ideas).toEqual([]);
    expect(b2.decididasHoy[0]).toMatchObject({ tipo: 'idea', id: '161', estado: 'autorizada', desde: 'marga' });
    expect(quitarDecidida(b, { tipo: 'pieza', id: '158', accion: 'programar' }).piezas).toHaveLength(1);
    expect(quitarDecidida(b, { tipo: 'cuenta', id: 'motos', accion: 'no' }).decididasHoy[0].titulo).toBe('@motos');
    const b3 = quitarDecidida(b, { tipo: 'accion', id: '12', accion: 'aprobar', ahora: 1 });
    expect(b3.acciones).toEqual([]);
    expect(b3.decididasHoy[0]).toMatchObject({ tipo: 'accion', id: '12', titulo: 'Mover a Juan de procesos a ventas', estado: 'ejecutada' });
  });
});

describe('modo demo', () => {
  beforeEach(() => reiniciarDemo());
  it('decide una sola vez y el segundo toque dice desde dónde', async () => {
    const { datos } = await cargarBandeja('demo');
    const n = contarPendientes(datos);
    const id = datos.ideas[0].id;
    expect(await decidir('demo', null, { tipo: 'idea', id, accion: 'autorizar' })).toMatchObject({ ok: true, cambio: true, estado: 'autorizada' });
    expect(contarPendientes(demoBandeja())).toBe(n - 1);
    expect(await decidir('demo', null, { tipo: 'idea', id, accion: 'descartar' })).toMatchObject({ yaDecidida: true, mensaje: 'Ya se decidió desde Marga.' });
  });
  it('acciones de Bartersito: aprobar una vez y queda en decididas hoy', async () => {
    const { datos } = await cargarBandeja('demo');
    const a = datos.acciones[0];
    expect(await decidir('demo', null, { tipo: 'accion', id: a.id, accion: 'aprobar' })).toMatchObject({ ok: true, cambio: true, estado: 'ejecutada' });
    const b = demoBandeja();
    expect(b.acciones.find((x) => x.id === a.id)).toBeUndefined();
    expect(b.decididasHoy[0]).toMatchObject({ tipo: 'accion', id: a.id, estado: 'ejecutada', desde: 'marga' });
    expect(b.decididasHoy[0].titulo.startsWith(a.titulo)).toBe(true);
    expect(await decidir('demo', null, { tipo: 'accion', id: a.id, accion: 'rechazar' })).toMatchObject({ yaDecidida: true });
  });
  it('sin la función en la base se muestra como no conectada', async () => {
    expect(await cargarBandeja('supabase', {})).toEqual({ sinConectar: true });
    const err = Object.assign(new Error('x'), { sinInstalar: true });
    expect(await cargarBandeja('supabase', { porDecidir: () => Promise.reject(err) })).toEqual({ sinConectar: true });
    expect(await decidir('supabase', { decidirAgencia: () => Promise.reject(new Error('Ya no existe.')) }, { tipo: 'idea', id: '1', accion: 'autorizar' })).toEqual({ ok: false, error: 'Ya no existe.' });
    expect((await decidir('demo', null, { tipo: 'pieza', id: '158', accion: 'cambios', texto: ' ' })).error).toMatch(/qué cambiar/);
  });
});
