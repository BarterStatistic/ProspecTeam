import { describe, expect, it } from 'vitest';
import { creditosPorEtapa, detenidos, diferencia, motivosCancelacion, periodosComparables, resultadoCitas, tiempoEnEtapa } from './panel.js';

const D = 86_400_000;
const NOW = new Date(2026, 11, 25, 12).getTime();
const f = (y, m, d) => new Date(y, m - 1, d).getTime();

describe('periodosComparables', () => {
  it('un mes se compara con los cinco anteriores', () => {
    const p = periodosComparables({ from: f(2026, 12, 1), to: f(2026, 12, 25) + D - 1, config: {}, now: NOW });
    expect(p.map((x) => x.etiqueta)).toEqual(['jul', 'ago', 'sep', 'oct', 'nov', 'dic']);
    expect(p.at(-1)).toMatchObject({ actual: true, enCurso: true });
    expect(p[4].to + 1).toBe(p[5].from);
  });
  it('elegir un mes pasado no recorre la serie', () => {
    const p = periodosComparables({ from: f(2026, 10, 1), to: f(2026, 11, 1) - 1, config: {}, now: NOW });
    expect(p.map((x) => x.etiqueta)).toEqual(['jul', 'ago', 'sep', 'oct', 'nov', 'dic']);
    expect(p.find((x) => x.actual).etiqueta).toBe('oct');
  });
  it('un mes más viejo que la serie sí la recorre', () => {
    const p = periodosComparables({ from: f(2026, 3, 1), to: f(2026, 4, 1) - 1, config: {}, now: NOW });
    expect(p[0]).toMatchObject({ etiqueta: 'mar', actual: true });
  });
  it('siete días se comparan con bloques de siete, sin huecos', () => {
    const p = periodosComparables({ from: f(2026, 12, 19), to: f(2026, 12, 25) + D - 1, config: {}, now: NOW });
    expect(p).toHaveLength(6);
    p.slice(1).forEach((x, i) => expect(x.from).toBe(p[i].to + 1));
    expect(p.at(-1).actual).toBe(true);
  });
  it('«Esta semana» va en curso; «7 días» ya está completo', () => {
    const lunes = f(2026, 12, 21);
    const p = periodosComparables({ from: lunes, to: lunes + 7 * D - 1, config: {}, now: NOW });
    expect(p.at(-1).enCurso).toBe(true);
    expect(p[4]).toMatchObject({ frase: 'del 14 dic al 20 dic', enCurso: false });
    expect(periodosComparables({ from: f(2026, 12, 19), to: f(2026, 12, 25) + D - 1, config: {}, now: NOW }).at(-1).enCurso).toBe(false);
  });
  it('«Todo» muestra los últimos seis meses', () => {
    expect(periodosComparables({ from: f(2025, 1, 1), to: f(2026, 12, 25) + D - 1, config: {}, now: NOW })).toHaveLength(6);
  });
  it('hoy se compara con los seis días anteriores', () => {
    expect(periodosComparables({ from: f(2026, 12, 25), to: f(2026, 12, 25) + D - 1, config: {}, now: NOW })).toHaveLength(7);
  });
  it('un rango largo son sus meses, y todos cuentan', () => {
    const p = periodosComparables({ from: f(2026, 10, 1), to: f(2026, 12, 25) + D - 1, config: {}, now: NOW });
    expect(p.map((x) => x.etiqueta)).toEqual(['oct', 'nov', 'dic']);
    expect(p.every((x) => x.actual)).toBe(true);
  });
});

it('diferencia en clientes, no en porcentaje', () => {
  const nov = { valor: 7, frase: 'en noviembre', corto: 'noviembre' };
  expect(diferencia({ valor: 2 }, nov)).toBe('5 menos que en noviembre');
  expect(diferencia({ valor: 7 }, nov)).toBe('Igual que en noviembre');
  expect(diferencia({ valor: 2, enCurso: true }, nov)).toBe('En curso. Noviembre: 7');
});

describe('tiempo en etapa', () => {
  const c = (id, section, stage, dias, extra = {}) => ({ id, firstName: id, section, stage, llegoAColumna: NOW - dias * D, createdBy: 'A', ...extra });
  const filas = tiempoEnEtapa(
    [c('a', 'procesos', 'bnc', 9, { folioDinamo: '1' }), c('b', 'procesos', 'bnc', 6), c('x', 'prospectos', 'no_cumple', 20), c('z', 'procesos', 'ec', 40, { createdBy: 'B' })], ['A'], NOW);
  it('marca a quien pasó el límite y respeta el vendedor', () => {
    expect(filas.find((r) => r.id === 'bnc')).toMatchObject({ pasados: 1 });
    expect(filas.find((r) => r.id === 'ec').clientes).toHaveLength(0);
  });
  it('«No cumple requisitos» no tiene límite', () => expect(filas.find((r) => r.id === 'no_cumple').pasados).toBe(0));
  it('los detenidos dicen lo que pide Dinamo', () => {
    const d = detenidos(filas, { 1: { etapas: { BNC: { icono: 'na' } } } });
    expect(d).toHaveLength(1);
    expect(d[0].motivo).toBe('Corregir en Buró (BNC)');
  });
});

it('créditos por etapa: primero lo que pide atención', () => {
  const r = creditosPorEtapa([{ folio: '1', etapas: { CC: { icono: 'ok' } } }, { folio: '2', etapas: { CC: { icono: 'na' } } }, { folio: '3', etapas: { CC: { icono: 'cancelado' } } }]);
  const cc = r.find((x) => x.etapa === 'CC');
  expect(cc.celdas.map((x) => x.estado)).toEqual(['rechazado', 'correccion', 'ok']);
  expect(cc).toMatchObject({ rechazados: 1, corregir: 1 });
});

it('citas pasadas sin asistencia se cuentan aparte de las que faltan', () => {
  const r = resultadoCitas([{ fechaCita: NOW - D, asistencia: 'asistio' }, { fechaCita: NOW - D }, { fechaCita: NOW + D }], NOW - 5 * D, NOW + 5 * D, [], NOW);
  expect(r).toMatchObject({ total: 3, asistio: 1, sinRegistrar: 1, porVenir: 1 });
});

it('motivos: ordenados y los que no tienen, al final', () => {
  const c = (m) => ({ section: 'cancelados', fechaCancelacion: NOW, motivoCancelacion: m });
  const r = motivosCancelacion([c('otro'), c('buro'), c('buro'), c(), c(), c()], NOW - D, NOW + D);
  expect(r.map((x) => [x.id, x.value])).toEqual([['buro', 2], ['otro', 1], ['sin', 3]]);
});
