import { describe, expect, it } from 'vitest';
import { elegirForma, esTiempo, formasCompatibles, formaValida, normalizarBloque, normalizarGrafica } from '../../supabase/functions/_shared/bartersitoLogic.js';
import { cincoNumeros, escala, filasDatos, formatear, graficaACsv, histograma, porciones, tendencia } from './graficas.js';

const g = (b) => normalizarGrafica({ tipo: 'grafica', ...b });

describe('formato de las gráficas', () => {
  it('acepta la forma de antes ({ label, value }) y la vuelve categorías y una serie', () => {
    const r = g({ titulo: 'Leads', filas: [{ label: 'A', value: 3 }, { label: 'B', value: '5' }, { label: '', value: 1 }] });
    expect(r.categorias).toEqual(['A', 'B']);
    expect(r.series).toEqual([{ nombre: 'Leads', valores: [3, 5] }]);
    expect(r.forma).toBe('barras');
  });

  it('acepta varias series y rellena con cero lo que falte', () => {
    const r = g({ categorias: ['Ene', 'Feb', 'Mar'], series: [{ nombre: 'Leads', valores: [10, 12, 15] }, { nombre: 'Ventas', valores: [2, 3] }] });
    expect(r.series[1].valores).toEqual([2, 3, 0]);
  });

  it('limpia números con $ , y %', () => {
    const r = g({ categorias: ['A'], series: [{ nombre: 'x', valores: ['$1,200'] }], unidad: '$' });
    expect(r.series[0].valores).toEqual([1200]);
  });

  it('descarta lo que no se puede dibujar', () => {
    expect(g({ categorias: ['A'], series: [{ nombre: 'x', valores: ['nada'] }] })).toBeNull();
    expect(g({ puntos: [{ x: 'a', y: 1 }] })).toBeNull();
    expect(g({ valores: [1, 2] })).toBeNull();
    expect(normalizarBloque({ tipo: 'grafica' })).toBeNull();
  });

  it('progreso: sin meta usa 100 si es porcentaje', () => {
    expect(g({ valor: 72, unidad: '%' })).toMatchObject({ valor: 72, meta: 100, forma: 'progreso_radial' });
    expect(g({ valor: 18, meta: 25, forma: 'medidor' }).forma).toBe('medidor');
  });

  it('entiende sinónimos de la forma', () => {
    expect(formaValida('Pastel')).toBe('circular');
    expect(formaValida('dona')).toBe('anillo');
    expect(formaValida('línea')).toBe('lineal');
    expect(formaValida('velocímetro')).toBe('medidor');
    expect(formaValida('inventada')).toBeNull();
  });
});

describe('elegir la mejor gráfica', () => {
  it('tiempo con una serie → área (crecimiento o caída)', () => {
    expect(g({ categorias: ['Ene', 'Feb', 'Mar', 'Abr'], series: [{ nombre: 'Clientes', valores: [5, 8, 7, 12] }] }).forma).toBe('area');
  });
  it('tiempo con varias series → líneas', () => {
    expect(g({ categorias: ['Sem 1', 'Sem 2', 'Sem 3'], series: [{ nombre: 'A', valores: [1, 2, 3] }, { nombre: 'B', valores: [3, 2, 1] }] }).forma).toBe('lineal');
  });
  it('etapas que bajan → embudo', () => {
    expect(g({ categorias: ['Leads', 'Contactados', 'Citas', 'Ventas'], series: [{ nombre: 'n', valores: [300, 180, 40, 12] }] }).forma).toBe('embudo');
  });
  it('porcentajes que suman 100 → anillo', () => {
    expect(g({ unidad: '%', categorias: ['Facebook', 'Instagram', 'WhatsApp'], series: [{ nombre: 'n', valores: [50, 30, 20] }] }).forma).toBe('anillo');
  });
  it('nombres largos o muchas categorías → barras horizontales', () => {
    expect(g({ categorias: ['Te autorizamos al instante', 'Potencia'], series: [{ nombre: 'n', valores: [3, 4] }] }).forma).toBe('barras_horizontales');
  });
  it('varias series sin tiempo → barras (o apiladas si lo pide)', () => {
    const base = { categorias: ['Ana', 'Luis'], series: [{ nombre: 'Contado', valores: [3, 4] }, { nombre: 'Crédito', valores: [1, 2] }] };
    expect(g(base).forma).toBe('barras');
    expect(g({ ...base, apilada: true }).forma).toBe('barras_apiladas');
  });
  it('puntos → dispersión; valores crudos → histograma; grupos → caja', () => {
    expect(g({ puntos: [{ x: 1, y: 2 }] }).forma).toBe('dispersion');
    expect(g({ valores: [1, 5, 3, 8] }).forma).toBe('histograma');
    expect(g({ grupos: [{ nombre: 'A', valores: [1, 2, 3] }] }).forma).toBe('caja');
  });
  it('si la que pidió Marga no le queda a los datos, la cambia', () => {
    // Pastel con negativos no se puede.
    expect(g({ forma: 'circular', categorias: ['A', 'B'], series: [{ nombre: 'n', valores: [5, -2] }] }).forma).toBe('barras');
    // Respeta la que sí le queda.
    expect(g({ forma: 'circular', categorias: ['A', 'B'], series: [{ nombre: 'n', valores: [5, 2] }] }).forma).toBe('circular');
  });
  it('ofrece solo las formas que le quedan a los datos', () => {
    const una = g({ categorias: ['A', 'B', 'C'], series: [{ nombre: 'n', valores: [1, 2, 3] }] });
    expect(formasCompatibles(una)).toEqual(expect.arrayContaining(['barras', 'lineal', 'circular', 'embudo']));
    expect(formasCompatibles(una)).not.toContain('barras_apiladas');
    expect(formasCompatibles(g({ valor: 3, meta: 4 }))).toEqual(['progreso_radial', 'medidor', 'barra_progreso']);
  });
  it('reconoce ejes de tiempo', () => {
    expect(esTiempo(['Ene', 'Feb', 'Mar'])).toBe(true);
    expect(esTiempo(['2026-10', '2026-11', '2026-12'])).toBe(true);
    expect(esTiempo(['Ana', 'Luis', 'Pedro'])).toBe(false);
  });
  it('elegirForma también sirve sin pedir nada', () => {
    expect(elegirForma({ valor: 1, meta: 2 })).toBe('progreso_radial');
  });
});

describe('cálculos de dibujo', () => {
  it('escala con marcas redondas que incluyen el cero', () => {
    const e = escala([3, 87]);
    expect(e.min).toBe(0);
    expect(e.max).toBeGreaterThanOrEqual(87);
    expect(e.marcas[0]).toBe(0);
    expect(e.y(e.max)).toBe(1);
  });
  it('formatea en español con unidad', () => {
    expect(formatear(1500, '$')).toBe('$1,500');
    expect(formatear(25000, '', { corto: true })).toBe('25 mil');
    expect(formatear(12, '%')).toBe('12 %');
    expect(formatear(NaN)).toBe('—');
  });
  it('histograma reparte todos los valores', () => {
    const grupos = histograma([1, 2, 2, 3, 7, 8, 9, 15]);
    expect(grupos.reduce((a, b) => a + b.cuenta, 0)).toBe(8);
    expect(grupos.length).toBeGreaterThanOrEqual(4);
  });
  it('cinco números de la caja', () => {
    expect(cincoNumeros([1, 2, 3, 4, 5])).toEqual({ min: 1, q1: 2, mediana: 3, q3: 4, max: 5 });
  });
  it('porciones suman 1', () => {
    const p = porciones(['A', 'B'], [1, 3]);
    expect(p[1]).toMatchObject({ fraccion: 0.75, inicio: 0.25 });
  });
  it('tendencia de la primera a la última', () => {
    expect(tendencia([10, 15])).toBe(50);
    expect(tendencia([0, 5])).toBeNull();
  });
  it('datos y CSV con comas protegidas', () => {
    const r = g({ categorias: ['Ana, la nueva'], series: [{ nombre: 'Ventas', valores: [3] }] });
    expect(filasDatos(r)).toEqual([['', 'Ventas'], ['Ana, la nueva', 3]]);
    expect(graficaACsv(r)).toContain('"Ana, la nueva",3');
  });
});
