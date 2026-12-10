import { describe, it, expect } from 'vitest';
import {
  CONFIG_DEFAULT,
  PROMOTOR_DEFAULT,
  tasaPara,
  nivelRacha,
  porcentajeRacha,
  calcularComision,
  mesVenta,
  fechaPago,
  numeroVentaPara,
  periodoVentaPara,
  cambiosDeMesVenta,
  etiquetaMes,
  sumarMes,
  agruparPorPago,
  baseComisionDe,
  tasasPrecioListaDe,
  tasaPrecioListaPara,
  categoriaTasa,
  normalizarTipoVenta,
  montoPrecioLista,
  baseGuardada,
  baseMostrada,
} from './comisiones.js';

const at = (y, m, d) => new Date(y, m - 1, d).getTime();

describe('tasaPara', () => {
  it('usa 3% en los esquemas motoxpress', () => {
    expect(tasaPara('motoxpress')).toBe(0.03);
    expect(tasaPara('motoxpress_flex')).toBe(0.03);
  });

  it('usa 4% en cualquier otro esquema', () => {
    expect(tasaPara('motonomina')).toBe(0.04);
    expect(tasaPara('credinamo')).toBe(0.04);
    expect(tasaPara('motonomina_flex')).toBe(0.04);
    expect(tasaPara('credinamo_flex')).toBe(0.04);
    expect(tasaPara('enganche50')).toBe(0.04);
  });
});

describe('racha', () => {
  it('sube un nivel por venta hasta el quinto', () => {
    expect(porcentajeRacha(1)).toBe(0.15);
    expect(porcentajeRacha(2)).toBe(0.2);
    expect(porcentajeRacha(3)).toBe(0.25);
    expect(porcentajeRacha(4)).toBe(0.3);
    expect(porcentajeRacha(5)).toBe(0.35);
  });

  it('se queda en el nivel 5 a partir de la sexta venta', () => {
    expect(nivelRacha(6)).toBe(5);
    expect(nivelRacha(12)).toBe(5);
    expect(porcentajeRacha(6)).toBe(0.35);
  });
});

describe('calcularComision', () => {
  it('la comisión total es el monto financiado por la tasa, sin descontar el 4.25%', () => {
    const r = calcularComision({
      montoFinanciado: 61865,
      esquemaId: 'motonomina',
      numeroVenta: 1,
      tienePromotor: false,
    });
    expect(r.tasa).toBe(0.04);
    expect(r.comisionTotal).toBeCloseTo(2474.6, 4);
    // El 4.25% se descuenta del pago individual, no de la comisión total:
    // comisionTotal × 15% × 0.9575.
    expect(r.comisionVendedor).toBeCloseTo(355.4144, 4);
  });

  it('sin promotor asignado no descuenta comisión de promotor', () => {
    const r = calcularComision({
      montoFinanciado: 61865,
      esquemaId: 'motonomina',
      numeroVenta: 1,
      tienePromotor: false,
    });
    expect(r.comisionPromotor).toBe(0);
    // netoAdmin = comisionTotal − comisionVendedor − comisionPromotor: absorbe
    // el 4.25% que no se descontó de la comisión total.
    expect(r.netoAdmin).toBeCloseTo(2119.1856, 4);
  });

  it('con promotor asignado descuenta el 10% de la comisión total, también neto del 4.25%', () => {
    const r = calcularComision({
      montoFinanciado: 61865,
      esquemaId: 'motonomina',
      numeroVenta: 1,
      tienePromotor: true,
    });
    expect(r.comisionPromotor).toBeCloseTo(236.943, 3);
    expect(r.netoAdmin).toBeCloseTo(1882.2426, 4);
  });

  it('aplica el 3% en motoxpress sobre el monto financiado completo', () => {
    const r = calcularComision({
      montoFinanciado: 100000,
      esquemaId: 'motoxpress',
      numeroVenta: 1,
      tienePromotor: false,
    });
    expect(r.comisionTotal).toBeCloseTo(100000 * 0.03, 6);
  });

  it('el total de las tres partes siempre cuadra con la comisión total', () => {
    const r = calcularComision({
      montoFinanciado: 173428,
      esquemaId: 'credinamo',
      numeroVenta: 4,
      tienePromotor: true,
    });
    expect(r.comisionVendedor + r.comisionPromotor + r.netoAdmin).toBeCloseTo(
      r.comisionTotal,
      6,
    );
  });

  it('con base precio de lista ignora esquema y monto financiado', () => {
    const r = calcularComision({
      montoFinanciado: 999999,
      esquemaId: 'motoxpress',
      numeroVenta: 1,
      tienePromotor: false,
      base: 'precioLista',
      montoBase: 83895 + 3983,
      tasaLista: 0.04,
    });
    expect(r.base).toBe('precioLista');
    expect(r.tasa).toBe(0.04);
    expect(r.montoBase).toBe(87878);
    expect(r.comisionTotal).toBeCloseTo(87878 * 0.04, 6);
  });

  it('con base precio de lista la cifra de Dinamo sigue mandando', () => {
    const r = calcularComision({
      numeroVenta: 1,
      tienePromotor: false,
      base: 'precioLista',
      montoBase: 50000,
      comisionDinamo: 1234,
    });
    expect(r.comisionTotal).toBe(1234);
  });

  it('expone el promotor por defecto que usa la interfaz', () => {
    expect(PROMOTOR_DEFAULT).toBe('Braulio Acosta');
  });
});

describe('mesVenta', () => {
  it('con diaInicioMes 1 coincide con el mes natural', () => {
    expect(mesVenta(at(2026, 9, 20), CONFIG_DEFAULT)).toBe('2026-09');
    expect(mesVenta(at(2026, 9, 1), CONFIG_DEFAULT)).toBe('2026-09');
    expect(mesVenta(at(2026, 8, 31), CONFIG_DEFAULT)).toBe('2026-08');
  });

  it('con diaInicioMes 26 corre la frontera del periodo', () => {
    const config = { ...CONFIG_DEFAULT, diaInicioMes: 26 };
    expect(mesVenta(at(2026, 9, 20), config)).toBe('2026-08');
    expect(mesVenta(at(2026, 9, 26), config)).toBe('2026-09');
    expect(mesVenta(at(2026, 9, 25), config)).toBe('2026-08');
  });

  it('cruza el fin de año correctamente', () => {
    const config = { ...CONFIG_DEFAULT, diaInicioMes: 26 };
    expect(mesVenta(at(2027, 1, 10), config)).toBe('2026-12');
  });
});

describe('fechaPago', () => {
  // Septiembre 2026: el 21 es lunes, el 25 viernes; el 2 de octubre es viernes.
  it('paga el mismo viernes cuando se factura el lunes (día de corte)', () => {
    expect(fechaPago(at(2026, 9, 21), CONFIG_DEFAULT)).toBe(at(2026, 9, 25));
  });

  it('recorre a la semana siguiente cuando se factura después del corte', () => {
    expect(fechaPago(at(2026, 9, 22), CONFIG_DEFAULT)).toBe(at(2026, 10, 2));
    expect(fechaPago(at(2026, 9, 27), CONFIG_DEFAULT)).toBe(at(2026, 10, 2));
  });

  it('ignora la hora del día de facturación', () => {
    const tarde = new Date(2026, 8, 21, 23, 45).getTime();
    expect(fechaPago(tarde, CONFIG_DEFAULT)).toBe(at(2026, 9, 25));
  });

  it('corre el pago una semana cuando el día de pago no va después del corte', () => {
    const config = { ...CONFIG_DEFAULT, diaCorte: 4, diaPago: 2 }; // corte jueves, pago martes
    // Miércoles 23 (antes del corte del jueves) → martes de la semana siguiente.
    expect(fechaPago(at(2026, 9, 23), config)).toBe(at(2026, 9, 29));
  });

  it('una excepción que cubra la fecha gana sobre la regla base', () => {
    const config = {
      ...CONFIG_DEFAULT,
      excepciones: [
        {
          id: 'e1',
          desde: at(2026, 9, 21),
          hasta: at(2026, 9, 27),
          fechaPago: at(2026, 9, 30),
          nota: 'Corte especial de cierre de mes',
        },
      ],
    };
    expect(fechaPago(at(2026, 9, 22), config)).toBe(at(2026, 9, 30));
    // Fuera del rango de la excepción, vuelve la regla base: el 28 es lunes
    // (día de corte), así que se paga el viernes de esa misma semana.
    expect(fechaPago(at(2026, 9, 28), config)).toBe(at(2026, 10, 2));
  });

  it('la excepción cubre todo el día de `hasta`, sin importar la hora', () => {
    const config = {
      ...CONFIG_DEFAULT,
      excepciones: [
        { id: 'e1', desde: at(2026, 9, 21), hasta: at(2026, 9, 27), fechaPago: at(2026, 9, 30) },
      ],
    };
    const domingoTarde = new Date(2026, 8, 27, 22, 0).getTime();
    expect(fechaPago(domingoTarde, config)).toBe(at(2026, 9, 30));
  });

  it('aplica los dos corrimientos cuando ambos se cumplen a la vez', () => {
    const config = { ...CONFIG_DEFAULT, diaCorte: 3, diaPago: 1 }; // corte miércoles, pago lunes
    // Jueves 24: cae después del corte (+1 semana) y el pago no va después del
    // corte (+1 semana más) → lunes 5 de octubre, dos semanas adelante.
    expect(fechaPago(at(2026, 9, 24), config)).toBe(at(2026, 10, 5));
  });
});

describe('fechaPago con configuración inválida', () => {
  // Con la config por defecto (corte lunes, pago viernes): el lunes 21 de
  // septiembre de 2026 se paga el viernes 25; el miércoles 23 cae después del
  // corte → viernes 2 de octubre.
  const lunes = at(2026, 9, 21);
  const miercoles = at(2026, 9, 23);
  const pagoDefault = at(2026, 10, 2);

  it.each([0, 8, '1', '3', null, undefined, NaN, 2.5])(
    'usa el día de corte por defecto cuando diaCorte es %s',
    (diaCorte) => {
      const config = { ...CONFIG_DEFAULT, diaCorte };
      expect(fechaPago(lunes, config)).toBe(at(2026, 9, 25));
      expect(fechaPago(miercoles, config)).toBe(pagoDefault);
    },
  );

  it.each([0, 8, '1', '5', null, undefined, NaN, 4.5])(
    'usa el día de pago por defecto cuando diaPago es %s',
    (diaPago) => {
      expect(fechaPago(miercoles, { ...CONFIG_DEFAULT, diaPago })).toBe(pagoDefault);
    },
  );
});

describe('fechaPago con excepciones mal formadas', () => {
  const enero = at(2026, 1, 14); // miércoles
  const pagoEnero = at(2026, 1, 23); // viernes de la semana siguiente
  const valida = { desde: at(2026, 9, 21), hasta: at(2026, 9, 27), fechaPago: at(2026, 9, 30) };

  it.each([
    ['desde null', { ...valida, desde: null }],
    ['hasta null', { ...valida, hasta: null }],
    ['fechaPago null', { ...valida, fechaPago: null }],
    ['desde undefined', { ...valida, desde: undefined }],
    ['desde string', { ...valida, desde: '2026-01-01' }],
    ['hasta NaN', { ...valida, hasta: NaN }],
    ['fechaPago string', { ...valida, fechaPago: '2026-09-30' }],
    ['desde Infinity', { ...valida, desde: -Infinity }],
  ])('ignora una excepción con %s', (_, excepcion) => {
    const config = {
      ...CONFIG_DEFAULT,
      excepciones: [{ id: 'mala', ...excepcion }],
    };
    // Una venta de enero no se va a pagar en septiembre (ni en 1970).
    expect(fechaPago(enero, config)).toBe(pagoEnero);
    // Y dentro del rango que habría cubierto, manda la regla base.
    expect(fechaPago(at(2026, 9, 23), config)).toBe(at(2026, 10, 2));
  });

  it('una excepción mala no tapa a una válida que viene después', () => {
    const config = {
      ...CONFIG_DEFAULT,
      excepciones: [
        { id: 'mala', desde: null, hasta: null, fechaPago: at(2026, 12, 31) },
        { id: 'buena', ...valida },
      ],
    };
    expect(fechaPago(at(2026, 9, 22), config)).toBe(at(2026, 9, 30));
  });
});

describe('numeroVentaPara', () => {
  const comisiones = [
    { id: 'a', vendedor: 'ana', mesVenta: '2026-09' },
    { id: 'b', vendedor: 'ana', mesVenta: '2026-09' },
    { id: 'c', vendedor: 'ana', mesVenta: '2026-08' },
    { id: 'd', vendedor: 'beto', mesVenta: '2026-09' },
  ];

  it('es la siguiente venta del vendedor en ese mes', () => {
    expect(numeroVentaPara(comisiones, { vendedor: 'ana', clave: '2026-09' })).toBe(3);
    expect(numeroVentaPara(comisiones, { vendedor: 'beto', clave: '2026-09' })).toBe(2);
  });

  it('es 1 cuando el vendedor no lleva ventas en el mes', () => {
    expect(numeroVentaPara(comisiones, { vendedor: 'ana', clave: '2026-10' })).toBe(1);
    expect(numeroVentaPara([], { vendedor: 'ana', clave: '2026-09' })).toBe(1);
  });

  it('no cuenta la comisión excluida (la que se está editando)', () => {
    expect(
      numeroVentaPara(comisiones, { vendedor: 'ana', clave: '2026-09', excluirId: 'b' }),
    ).toBe(2);
  });

  it('tolera una lista ausente', () => {
    expect(numeroVentaPara(undefined, { vendedor: 'ana', clave: '2026-09' })).toBe(1);
  });
});

describe('mesVenta con meses de venta registrados', () => {
  const oct = { id: 'oct', clave: '2026-10', inicio: at(2026, 9, 26), fin: at(2026, 10, 25) };
  const config = { ...CONFIG_DEFAULT, periodosVenta: [oct] };

  it('el rango registrado manda, con inicio y fin inclusivos', () => {
    expect(mesVenta(at(2026, 9, 26), config)).toBe('2026-10');
    expect(mesVenta(new Date(2026, 9, 25, 23, 59).getTime(), config)).toBe('2026-10');
    expect(periodoVentaPara(at(2026, 10, 1), config)?.id).toBe('oct');
  });

  it('fuera del rango aplica la regla por día', () => {
    expect(mesVenta(at(2026, 9, 25), config)).toBe('2026-09');
    expect(periodoVentaPara(at(2026, 9, 25), config)).toBeNull();
  });

  it('un día después del fin no suma a la racha del mes registrado', () => {
    // La regla por día diría '2026-10', pero octubre ya terminó el 25.
    expect(mesVenta(at(2026, 10, 27), config)).toBe('2026-11');
  });

  it('un día antes del inicio con la clave ocupada se recorre al mes anterior', () => {
    const conf = {
      ...CONFIG_DEFAULT,
      periodosVenta: [{ id: 'x', clave: '2026-09', inicio: at(2026, 9, 10), fin: at(2026, 10, 5) }],
    };
    expect(mesVenta(at(2026, 9, 3), conf)).toBe('2026-08');
  });

  it('ignora periodos inválidos (fin antes del inicio, clave mala, fechas nulas)', () => {
    const conf = {
      ...CONFIG_DEFAULT,
      periodosVenta: [
        { id: 'a', clave: '2026-10', inicio: at(2026, 10, 20), fin: at(2026, 10, 1) },
        { id: 'b', clave: '2026-13', inicio: at(2026, 10, 1), fin: at(2026, 10, 20) },
        { id: 'c', clave: '2026-11', inicio: null, fin: at(2026, 10, 20) },
      ],
    };
    expect(mesVenta(at(2026, 10, 10), conf)).toBe('2026-10');
    expect(periodoVentaPara(at(2026, 10, 10), conf)).toBeNull();
  });
});

describe('cambiosDeMesVenta', () => {
  it('lista las comisiones cuyo mes guardado ya no corresponde', () => {
    const config = {
      ...CONFIG_DEFAULT,
      periodosVenta: [{ id: 'o', clave: '2026-10', inicio: at(2026, 9, 26), fin: at(2026, 10, 25) }],
    };
    const comisiones = [
      { id: 'a', fechaFacturacion: at(2026, 9, 10), mesVenta: '2026-09' },
      { id: 'b', fechaFacturacion: at(2026, 9, 28), mesVenta: '2026-09' },
      { id: 'c', fechaFacturacion: null, mesVenta: '2026-09' },
    ];
    expect(cambiosDeMesVenta(comisiones, config)).toEqual([
      { id: 'b', de: '2026-09', a: '2026-10' },
    ]);
  });
});

describe('sumarMes / etiquetaMes', () => {
  it('cruza el año en ambos sentidos', () => {
    expect(sumarMes('2026-12', 1)).toBe('2027-01');
    expect(sumarMes('2026-01', -1)).toBe('2025-12');
  });

  it('da el nombre del mes con mayúscula', () => {
    expect(etiquetaMes('2026-10')).toBe('Octubre 2026');
  });
});

describe('agruparPorPago', () => {
  const d = (y, m, dia) => new Date(y, m - 1, dia).getTime();
  const com = (id, fechaPagoTs) => ({ id, fechaPagoTs });
  const ahora = d(2026, 10, 7) + 15 * 3_600_000; // 7 oct 2026, 3 p.m.

  it('pendientes del más cercano al más lejano, luego pasados del más reciente al más viejo', () => {
    const grupos = agruparPorPago(
      [com('a', d(2026, 10, 16)), com('b', d(2026, 9, 25)), com('c', d(2026, 10, 9)), com('d', d(2026, 10, 2))],
      ahora,
    );
    expect(grupos.map((g) => g.ts)).toEqual([
      d(2026, 10, 9),
      d(2026, 10, 16),
      d(2026, 10, 2),
      d(2026, 9, 25),
    ]);
  });

  it('solo el pago pendiente más cercano es "próximo"', () => {
    const grupos = agruparPorPago([com('a', d(2026, 10, 16)), com('b', d(2026, 10, 9))], ahora);
    expect(grupos.map((g) => g.proximo)).toEqual([true, false]);
  });

  it('el pago de hoy cuenta como próximo aunque ya pasó la medianoche', () => {
    const grupos = agruparPorPago([com('a', d(2026, 10, 7)), com('b', d(2026, 10, 9))], ahora);
    expect(grupos[0]).toMatchObject({ ts: d(2026, 10, 7), proximo: true });
  });

  it('sin pagos pendientes, ninguno es próximo', () => {
    const grupos = agruparPorPago([com('a', d(2026, 10, 2))], ahora);
    expect(grupos[0].proximo).toBe(false);
  });

  it('junta en un grupo las comisiones con la misma fecha de pago', () => {
    const grupos = agruparPorPago([com('a', d(2026, 10, 9)), com('b', d(2026, 10, 9))], ahora);
    expect(grupos).toHaveLength(1);
    expect(grupos[0].filas.map((c) => c.id)).toEqual(['a', 'b']);
  });
});

describe('mesesDisponibles', () => {
  it('incluye el mes en curso y ordena del más reciente al más viejo', async () => {
    const { mesesDisponibles } = await import('./comisiones.js');
    expect(mesesDisponibles(['2026-08', '2026-10', '2026-08', 'basura'], '2026-11')).toEqual([
      '2026-11',
      '2026-10',
      '2026-08',
    ]);
  });
});

describe('totalPromotor', () => {
  it('suma solo lo del promotor indicado', async () => {
    const { totalPromotor } = await import('./comisiones.js');
    const lista = [
      { promotor: 'Cintya Cardona', comisionPromotor: 100 },
      { promotor: 'Cintya Cardona', comisionPromotor: 50 },
      { promotor: '', comisionPromotor: 0 },
    ];
    expect(totalPromotor(lista, 'Cintya Cardona')).toBe(150);
    expect(totalPromotor(lista, '')).toBe(0);
  });
});

describe('base de comisión', () => {
  it('por default es precio de lista: 4 % crédito convencional; 3 % Motoxpress, contado y MSI', () => {
    expect(baseComisionDe({})).toBe('precioLista');
    expect(baseComisionDe(CONFIG_DEFAULT)).toBe('precioLista');
    expect(tasaPrecioListaPara({}, 'Crédito', 'motonomina')).toBe(0.04);
    expect(tasaPrecioListaPara({}, 'Crédito', 'credinamo_flex')).toBe(0.04);
    expect(tasaPrecioListaPara({}, 'Crédito', 'motoxpress')).toBe(0.03);
    expect(tasaPrecioListaPara({}, 'Crédito', 'motoxpress_flex')).toBe(0.03);
    expect(tasaPrecioListaPara({}, 'Contado', '')).toBe(0.03);
    expect(tasaPrecioListaPara({}, 'MSI', '')).toBe(0.03);
  });

  it('el tipo de venta vacío o desconocido cuenta como crédito', () => {
    expect(normalizarTipoVenta('')).toBe('Crédito');
    expect(normalizarTipoVenta(undefined)).toBe('Crédito');
    expect(normalizarTipoVenta('credito')).toBe('Crédito');
    expect(normalizarTipoVenta('contado')).toBe('Contado');
    expect(normalizarTipoVenta('msi')).toBe('MSI');
    expect(categoriaTasa('Contado', 'motoxpress')).toBe('contado');
  });

  it('se puede volver a monto financiado; valores raros caen en precio de lista', () => {
    expect(baseComisionDe({ baseComision: 'montoFinanciado' })).toBe('montoFinanciado');
    expect(baseComisionDe({ baseComision: 'otra' })).toBe('precioLista');
    const t = tasasPrecioListaDe({ tasasPrecioLista: { convencional: 0.05, contado: 0, msi: 4 } });
    expect(t).toEqual({ convencional: 0.05, motoxpress: 0.03, contado: 0.03, msi: 0.03 });
  });

  it('el precio de lista ignora el descuento de promoción y suma el servicio', () => {
    expect(montoPrecioLista({ precio: 67116, precioLista: 83895, servicio: 3983 }, true)).toBe(87878);
    expect(montoPrecioLista({ precio: 26145, servicio: 2287 }, false)).toBe(26145);
  });

  it('una comisión vieja (sin baseComision) se recalcula sobre monto financiado', () => {
    const p = baseGuardada({ montoFinanciado: 61865, esquemaId: 'motonomina', tasa: 0.04 });
    expect(p.base).toBe('montoFinanciado');
    const r = calcularComision({ ...p, numeroVenta: 1, tienePromotor: false });
    expect(r.comisionTotal).toBeCloseTo(2474.6, 4);
  });

  it('una comisión de precio de lista conserva su base y tasa al recalcular', () => {
    const p = baseGuardada({ baseComision: 'precioLista', montoBase: 50000, tasa: 0.05, montoFinanciado: null });
    const r = calcularComision({ ...p, numeroVenta: 2, tienePromotor: true });
    expect(r.comisionTotal).toBeCloseTo(2500, 6);
  });

  it('baseMostrada distingue la base de cada comisión', () => {
    expect(baseMostrada({ baseComision: 'precioLista', montoBase: 100 })).toEqual({ monto: 100, etiqueta: 'Precio de lista' });
    expect(baseMostrada({ montoFinanciado: 200 })).toEqual({ monto: 200, etiqueta: 'Financiado' });
  });
});
