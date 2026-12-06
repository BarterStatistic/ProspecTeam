import { describe, it, expect } from 'vitest';
import { preguntarBartersito, SIN_CONEXION } from './bartersito.js';

describe('preguntarBartersito', () => {
  it('rechaza a vendedores y promotores sin llamar al servidor', async () => {
    let llamadas = 0;
    const store = { bartersito: async () => (llamadas++, { texto: 'x' }) };
    await expect(preguntarBartersito('hola', { role: 'vendedor', modo: 'supabase', store })).rejects.toThrow(
      /administrador/,
    );
    await expect(preguntarBartersito('hola', { role: 'promotor', modo: 'demo', store })).rejects.toThrow(
      /administrador/,
    );
    expect(llamadas).toBe(0);
  });

  it('sin conexión lo dice, sin inventar datos', async () => {
    const sinFuncion = await preguntarBartersito('Resumen de hoy', { role: 'admin', modo: 'firestore', store: {} });
    expect(sinFuncion).toEqual({ texto: SIN_CONEXION });

    const store = {
      bartersito: async () => {
        throw Object.assign(new Error('404'), { sinInstalar: true });
      },
    };
    expect(await preguntarBartersito('hola', { role: 'admin', modo: 'supabase', store })).toEqual({
      texto: SIN_CONEXION,
    });
  });

  it('con conexión devuelve la respuesta del servidor', async () => {
    const store = { bartersito: async (t) => ({ texto: `eco: ${t}`, grafica: [{ label: 'A', value: 1 }] }) };
    const r = await preguntarBartersito('hola', { role: 'admin', modo: 'supabase', store });
    expect(r.texto).toBe('eco: hola');
    expect(r.grafica).toHaveLength(1);
  });

  it('propaga los errores reales del servidor', async () => {
    const store = {
      bartersito: async () => {
        throw new Error('Bartersito tardó demasiado.');
      },
    };
    await expect(preguntarBartersito('hola', { role: 'admin', modo: 'supabase', store })).rejects.toThrow(/tardó/);
  });

  it('en demo contesta con una respuesta de muestra', async () => {
    const r = await preguntarBartersito('¿Qué anuncio trae más calientes?', { role: 'admin', modo: 'demo' });
    expect(r.bloques.find((b) => b.tipo === 'grafica').categorias.length).toBeGreaterThan(0);
  });
});

import {
  cargarConversacion, guardarConversacion, saludoDelDia, tablaACsv, textoParaVoz, MAX_GUARDADOS,
} from './bartersito.js';
import { normalizarResumen } from './resumenDia.js';

const memoria = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};

describe('modo conversación', () => {
  it('el demo trae bloques (tabla, gráfica, sugerencias)', async () => {
    const r = await preguntarBartersito('¿Qué anuncio trae más calientes?', { role: 'admin', modo: 'demo', store: {} });
    expect(r.bloques.map((b) => b.tipo)).toEqual(['tabla', 'grafica', 'sugerencias']);
  });

  it('separa los bloques ```marga``` aunque la Edge Function sea la versión anterior', async () => {
    const store = { bartersito: async () => ({ texto: 'Listo\n```marga\n{"tipo":"resumen","puntos":["uno"]}\n```' }) };
    const r = await preguntarBartersito('x', { role: 'admin', modo: 'supabase', store });
    expect(r.texto).toBe('Listo');
    expect(r.bloques[0]).toMatchObject({ tipo: 'resumen', puntos: ['uno'] });
  });

  it('guarda la plática sin el saludo del día y con tope', () => {
    const alm = memoria();
    const muchos = Array.from({ length: MAX_GUARDADOS + 5 }, (_, i) => ({ de: 'yo', texto: `m${i}` }));
    guardarConversacion([{ de: 'bot', texto: 'hola', efimero: true }, ...muchos], alm);
    const leidos = cargarConversacion(alm);
    expect(leidos).toHaveLength(MAX_GUARDADOS);
    expect(leidos.some((m) => m.efimero)).toBe(false);
  });

  it('lee mal guardado como plática vacía', () => {
    const alm = memoria();
    alm.setItem('marga.bartersito.conversacion', '{roto');
    expect(cargarConversacion(alm)).toEqual([]);
  });

  it('saludo del día con cifras y sugerencias, o saludo simple sin datos', () => {
    const r = normalizarResumen({
      alex: { hoy: { conversaciones: 12, con_documentos: 4, aptos_con_documentos: 3 }, semana: { aptos_con_documentos: 9 } },
      gasto: { ayer: 230, mes: 6550 },
      decisiones: { agencia: 2, alex: 1 },
    });
    const s = saludoDelDia(r, { sinAtender: 4, ahora: new Date(2026, 11, 4, 9) });
    expect(s.texto).toMatch(/^Buenos días, Braulio/);
    expect(s.texto).toMatch(/4 prospectos sin atender/);
    const kpis = s.bloques.find((b) => b.tipo === 'kpis').items;
    expect(kpis.find((k) => k.label === 'Por decidir').valor).toBe('3');
    expect(kpis.find((k) => k.label === 'Gasto de ayer').valor).toBe('$230');
    expect(s.efimero).toBe(true);
    expect(saludoDelDia(null, { ahora: new Date(2026, 11, 4, 20) }).texto).toMatch(/^Buenas noches/);
  });

  it('texto para voz sin enlaces ni emojis ni markdown', () => {
    expect(textoParaVoz('**Listo** 🚀 mira https://a.com/x ya')).toBe('Listo mira ya');
  });

  it('CSV escapa comas y comillas', () => {
    const csv = tablaACsv({ columnas: ['A', 'B'], filas: [['x, y', 'di "hola"'], [1, 2]] });
    expect(csv).toBe('﻿A,B\r\n"x, y","di ""hola"""\r\n1,2');
  });
});
