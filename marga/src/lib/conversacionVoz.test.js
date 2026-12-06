import { describe, expect, it } from 'vitest';
import { conMarcaVoz, ESTADO_INICIAL, esDespedida, LEYENDA, siguiente, SILENCIOS_PARA_PAUSAR } from './conversacionVoz.js';
import { frases } from './voz.js';

const ir = (estado, ...eventos) => eventos.reduce((a, e) => siguiente(a, e), { estado, silencios: 0 });

describe('ciclo de la conversación por voz', () => {
  it('escucha → piensa → habla → vuelve a escuchar sola', () => {
    let s = ESTADO_INICIAL;
    s = siguiente(s, { tipo: 'oido', texto: '¿Cómo vamos hoy?' });
    expect(s.estado).toBe('pensando');
    s = siguiente(s, { tipo: 'respuesta' });
    expect(s.estado).toBe('hablando');
    s = siguiente(s, { tipo: 'fin_habla' });
    expect(s.estado).toBe('escuchando');
  });

  it('se pausa tras varios silencios seguidos y no antes', () => {
    let s = ESTADO_INICIAL;
    for (let i = 1; i < SILENCIOS_PARA_PAUSAR; i++) {
      s = siguiente(s, { tipo: 'silencio' });
      expect(s.estado).toBe('escuchando');
    }
    s = siguiente(s, { tipo: 'oido', texto: '   ' }); // oír vacío cuenta como silencio
    expect(s.estado).toBe('en_pausa');
  });

  it('hablar reinicia la cuenta de silencios', () => {
    const s = ir('escuchando', { tipo: 'silencio' }, { tipo: 'oido', texto: 'hola' }, { tipo: 'respuesta' }, { tipo: 'fin_habla' });
    expect(s).toEqual({ estado: 'escuchando', silencios: 0 });
  });

  it('al despedirse termina después de contestar', () => {
    expect(ir('hablando', { tipo: 'fin_habla', despedida: true }).estado).toBe('terminada');
  });

  it('tocar el orbe interrumpe, reanuda o vuelve a empezar', () => {
    expect(ir('hablando', { tipo: 'tocar' }).estado).toBe('escuchando');
    expect(ir('en_pausa', { tipo: 'tocar' }).estado).toBe('escuchando');
    expect(ir('terminada', { tipo: 'tocar' }).estado).toBe('escuchando');
    expect(ir('pensando', { tipo: 'tocar' }).estado).toBe('pensando');
  });

  it('un error pausa y salir termina', () => {
    expect(ir('escuchando', { tipo: 'error' }).estado).toBe('en_pausa');
    expect(ir('escuchando', { tipo: 'pausar' }).estado).toBe('en_pausa');
    expect(ir('pensando', { tipo: 'salir' }).estado).toBe('terminada');
  });

  it('cada estado tiene su leyenda', () => {
    for (const e of ['escuchando', 'pensando', 'hablando', 'en_pausa', 'terminada']) expect(LEYENDA[e]).toBeTruthy();
  });
});

describe('esDespedida', () => {
  it('reconoce despedidas al final', () => {
    for (const t of ['Eso es todo, gracias', 'Gracias Marga, es todo.', 'adiós', 'Hasta luego Marga', 'ya no necesito nada', 'Termina la conversación']) {
      expect(esDespedida(t), t).toBe(true);
    }
  });

  it('no confunde preguntas normales', () => {
    for (const t of ['¿Es todo lo que vendimos hoy?', 'Dime todo de los leads', 'gracias', '', null]) {
      expect(esDespedida(t), String(t)).toBe(false);
    }
  });
});

describe('conMarcaVoz', () => {
  it('agrega la marca que pide respuesta corta', () => {
    expect(conMarcaVoz('  ¿Cómo vamos? ')).toBe('¿Cómo vamos? [voz]');
  });
});

describe('frases', () => {
  it('parte el texto en frases para leerlas una tras otra', () => {
    expect(frases('Vamos bien. Hay 4 sin atender! ¿Te los enseño?')).toEqual(['Vamos bien.', 'Hay 4 sin atender!', '¿Te los enseño?']);
  });

  it('corta frases muy largas y aguanta vacíos', () => {
    const larga = `${'uno, '.repeat(80)}fin`;
    expect(frases(larga).every((f) => f.length <= 220)).toBe(true);
    expect(frases('')).toEqual([]);
    expect(frases(null)).toEqual([]);
  });
});
