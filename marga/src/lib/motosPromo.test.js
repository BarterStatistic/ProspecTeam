import { describe, it, expect } from 'vitest';
import { MODELS, SCHEMES, aplicarCatalogo, motoPorNombre } from './motos.js';
import { precioEfectivo, calcularFinanciamiento } from './cotizador.js';

// Como queda el catálogo con la promoción: Credinamo Flex desde 5 %.
SCHEMES.credinamo_flex.min = 5;
SCHEMES.credinamo_flex.levels[0].range = [5, 49.99];

const base = { esquemas: {}, modelos: [['COMANDO', 83895, 3983], ['U5', 26145, 2287], ['R4', 55335, 3000]] };

describe('promociones del catálogo', () => {
  it('aplica el descuento y conserva el precio de lista', () => {
    aplicarCatalogo({ ...base, promos: { COMANDO: { pct: 20, solo_contado: false, etiqueta: 'Promoción Buen Fin' }, U5: { pct: 20, solo_contado: true, etiqueta: 'Promoción Buen Fin' } } });
    expect(motoPorNombre('COMANDO')).toMatchObject({ precio: 67116, precioLista: 83895, promo: { pct: 20 } });
    expect(motoPorNombre('U5')).toMatchObject({ precio: 26145, promo: { soloContado: true } });
    expect(motoPorNombre('U5').precioLista).toBeUndefined();
    expect(motoPorNombre('R4').promo).toBeUndefined();
  });
  // Caso real (Credinamo Flex, folio 443296): Dinamo aplica el descuento a la
  // moto Y al servicio preventivo; con $2,351.01 de enganche cobra $817.
  it('con servicio, el descuento aplica sobre moto + servicio', () => {
    aplicarCatalogo({
      esquemas: {},
      modelos: [['RAYO ELITE 250', 52805, 2512]],
      promos: { 'RAYO ELITE 250': { pct: 15, solo_contado: false } },
    });
    const moto = motoPorNombre('RAYO ELITE 250');
    expect(precioEfectivo(moto, true)).toBe(47019.45);
    expect(precioEfectivo(moto, false)).toBe(44884);
    expect(
      calcularFinanciamiento({ motoNombre: moto.nombre, incluyeServicio: true, esquemaId: 'credinamo_flex', enganche: 2351.01 }),
    ).toMatchObject({ enganchePct: 5, parcialidad: 817, montoFinanciado: 138890 });
  });
  // Caso real (R4, sin descuento en la moto): Dinamo acepta $2,893 como 5 %
  // porque durante la promoción el servicio preventivo lleva 15 % de descuento.
  it('durante la promoción el servicio baja 15 % aunque la moto no tenga descuento', () => {
    aplicarCatalogo({
      esquemas: {},
      modelos: [['R4', 55335, 2962], ['RAYO ELITE 250', 52805, 2512]],
      promos: { 'RAYO ELITE 250': { pct: 15, solo_contado: false } },
    });
    const r4 = motoPorNombre('R4');
    expect(precioEfectivo(r4, true)).toBe(57852.7);
    expect(precioEfectivo(r4, false)).toBe(55335);
    expect(
      calcularFinanciamiento({ motoNombre: 'R4', incluyeServicio: true, esquemaId: 'credinamo_flex', enganche: 2893 }).enganchePct,
    ).toBe(5);
  });
  it('sin promos vuelve al precio de lista', () => {
    aplicarCatalogo(base);
    expect(MODELS.every((m) => !m.promo && !m.precioLista)).toBe(true);
    expect(motoPorNombre('COMANDO').precio).toBe(83895);
    expect(precioEfectivo(motoPorNombre('COMANDO'), true)).toBe(83895 + 3983);
  });
});
