import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { escuchar, esMovil, pausaPara, PAUSAS } from './voz.js';

// Reconocedor de voz falso: guarda cada encendido para poder simular lo que hace el navegador.
let encendidos;
class RecFalso {
  constructor() {
    encendidos.push(this);
  }
  start() {
    this.activo = true;
  }
  abort() {
    this.activo = false;
  }
  decir(...partes) {
    this.onresult?.({ results: partes.map((t) => [{ transcript: t }]) });
  }
  apagar() {
    this.activo = false;
    this.onend?.();
  }
}

function conNavegador(userAgent = 'Mozilla/5.0 (Windows NT 10.0) Chrome/140', maxTouchPoints = 0) {
  globalThis.window = { SpeechRecognition: RecFalso, navigator: { userAgent, maxTouchPoints } };
}

describe('pausaPara', () => {
  it('usa la pausa elegida cuando la frase está completa', () => {
    expect(pausaPara('Hazme la tabla de ventas', 2500)).toBe(2500);
  });
  it('espera el doble si te quedaste en una palabra que no cierra la idea', () => {
    expect(pausaPara('Quiero las ventas de', 2500)).toBe(5000);
    expect(pausaPara('y este…', 1500)).toBe(3000);
  });
  it('nunca pasa de 6 segundos', () => {
    expect(pausaPara('pero', PAUSAS.larga)).toBe(6000);
  });
});

describe('esMovil', () => {
  it('reconoce Android, iPhone y el iPad que dice ser Mac', () => {
    expect(esMovil({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-X200)' })).toBe(true);
    expect(esMovil({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)' })).toBe(true);
    expect(esMovil({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', maxTouchPoints: 5 })).toBe(true);
  });
  it('una computadora no es móvil', () => {
    expect(esMovil({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', maxTouchPoints: 0 })).toBe(false);
    expect(esMovil({ userAgent: 'Mozilla/5.0 (Windows NT 10.0)' })).toBe(false);
  });
});

describe('escuchar', () => {
  beforeEach(() => {
    encendidos = [];
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    delete globalThis.window;
  });

  it('no corta a los 1.2 s: espera la pausa elegida', async () => {
    conNavegador();
    const { resultado } = escuchar({ pausaMs: 2500 });
    encendidos[0].decir('Hazme la tabla');
    let listo = false;
    resultado.then(() => (listo = true));
    await vi.advanceTimersByTimeAsync(2000);
    expect(listo).toBe(false);
    await vi.advanceTimersByTimeAsync(600);
    await expect(resultado).resolves.toBe('Hazme la tabla');
  });

  it('en tablet, si el navegador apaga el dictado en tu pausa, lo vuelve a encender y junta todo', async () => {
    conNavegador('Mozilla/5.0 (Linux; Android 14; SM-X200)');
    const { resultado } = escuchar({ pausaMs: 2500 });
    expect(encendidos[0].continuous).toBe(false);
    encendidos[0].decir('Quiero las ventas de');
    encendidos[0].apagar(); // Android corta en cuanto te quedas pensando
    expect(encendidos).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(3500); // pensando (la frase quedó colgando: espera 5 s)
    encendidos[1].decir('noviembre por vendedor');
    await vi.advanceTimersByTimeAsync(2600);
    await expect(resultado).resolves.toBe('Quiero las ventas de noviembre por vendedor');
  });

  it('detener() manda al instante lo que ya se oyó', async () => {
    conNavegador();
    const { resultado, detener } = escuchar({ pausaMs: 4000 });
    encendidos[0].decir('Resumen de hoy');
    detener();
    await expect(resultado).resolves.toBe('Resumen de hoy');
  });

  it('si no dices nada, termina con texto vacío', async () => {
    conNavegador();
    const { resultado } = escuchar({ esperaMs: 9000 });
    encendidos[0].apagar(); // el navegador se rinde antes; se vuelve a encender
    await vi.advanceTimersByTimeAsync(9000);
    await expect(resultado).resolves.toBe('');
  });

  it('sin permiso de micrófono avisa en español', async () => {
    conNavegador();
    const { resultado } = escuchar();
    encendidos[0].onerror({ error: 'not-allowed' });
    await expect(resultado).rejects.toThrow(/permiso al micrófono/);
  });
});
