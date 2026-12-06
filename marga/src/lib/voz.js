// Voz del modo conversación con Bartersito, con lo que ya trae el navegador (sin costo):
// dictado (SpeechRecognition) y lectura en voz alta (speechSynthesis). Si el navegador no los
// tiene (Firefox no dicta), los botones simplemente no aparecen.
//
// Voz preferida: mujer tranquila o voz grave, en español de México (decisión de Braulio para la
// agencia, 2026-11). Se elige la mejor que haya instalada.

const nav = () => (typeof window === 'undefined' ? null : window);

export function puedeDictar() {
  const w = nav();
  return !!(w && (w.SpeechRecognition || w.webkitSpeechRecognition));
}

export function puedeLeer() {
  const w = nav();
  return !!(w && w.speechSynthesis && w.SpeechSynthesisUtterance);
}

/** Mejor voz en español: primero es-MX, luego es-US, luego cualquier es; entre ellas, femenina natural. */
export function elegirVoz(voces) {
  const es = (voces ?? []).filter((v) => /^es([-_]|$)/i.test(v.lang));
  if (!es.length) return null;
  const puntos = (v) =>
    (/es[-_]MX/i.test(v.lang) ? 4 : /es[-_](US|419)/i.test(v.lang) ? 2 : 0) +
    (/natural|neural|online/i.test(v.name) ? 3 : 0) +
    (/dalia|paulina|sabina|helena|elvira|female|mujer/i.test(v.name) ? 2 : 0);
  return [...es].sort((a, b) => puntos(b) - puntos(a))[0];
}

/** Lee un texto en voz alta. Corta lo que se esté leyendo. */
export function leer(texto) {
  const w = nav();
  if (!puedeLeer() || !texto) return;
  w.speechSynthesis.cancel();
  const u = new w.SpeechSynthesisUtterance(texto);
  const voz = elegirVoz(w.speechSynthesis.getVoices());
  if (voz) u.voice = voz;
  u.lang = voz?.lang ?? 'es-MX';
  u.rate = 0.98;
  u.pitch = 0.95;
  w.speechSynthesis.speak(u);
}

export function callar() {
  const w = nav();
  if (puedeLeer()) w.speechSynthesis.cancel();
}

/**
 * Empieza a dictar. `alTexto(parcial, final)` se llama mientras se habla; `alTerminar(textoFinal)`
 * al soltar. Devuelve una función para detener, o null si no se puede.
 */
export function dictar({ alTexto, alTerminar, alError }) {
  const w = nav();
  const Rec = w && (w.SpeechRecognition || w.webkitSpeechRecognition);
  if (!Rec) return null;
  const rec = new Rec();
  rec.lang = 'es-MX';
  rec.interimResults = true;
  rec.continuous = false;
  let final = '';
  rec.onresult = (e) => {
    let parcial = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) final += t;
      else parcial += t;
    }
    alTexto?.((final + parcial).trim(), final.trim());
  };
  rec.onerror = (e) => alError?.(e.error === 'not-allowed' ? 'Dale permiso al micrófono para dictar.' : 'No te escuché bien. Intenta de nuevo.');
  rec.onend = () => alTerminar?.(final.trim());
  rec.start();
  return () => rec.stop();
}

// --- Conversación manos libres (2026-12-04) --------------------------------------------------------
// Para platicar sin tocar botones: hablar() lee frase por frase (Chrome corta los textos largos y así
// además empieza a sonar antes) y escuchar() termina sola cuando dejas de hablar.

/** Parte un texto en frases cortas para leerlas una tras otra. */
export function frases(texto) {
  const limpio = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (!limpio) return [];
  // Los signos de apertura (¿ ¡) se quedan con su frase.
  const partes = limpio.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) ?? [limpio];
  const salida = [];
  for (const p of partes.map((x) => x.trim()).filter(Boolean)) {
    // Una frase muy larga se corta en comas para no pasar de ~220 caracteres.
    if (p.length <= 220) salida.push(p);
    else salida.push(...(p.match(/.{1,220}(,|$)/g) ?? [p]).map((x) => x.trim()).filter(Boolean));
  }
  return salida;
}

/**
 * Lee un texto en voz alta. Devuelve `{ terminado, cancelar }`: `terminado` es una promesa que se
 * cumple al acabar (o al cancelar). `alHablar(activo)` avisa cuando suena y cuando calla, para animar.
 */
export function hablar(texto, { alHablar } = {}) {
  const w = nav();
  const lista = frases(texto);
  if (!puedeLeer() || !lista.length) return { terminado: Promise.resolve(), cancelar: () => {} };
  w.speechSynthesis.cancel();
  const voz = elegirVoz(w.speechSynthesis.getVoices());
  let cancelado = false;
  let resolver;
  const terminado = new Promise((r) => (resolver = r));
  let pendientes = lista.length;
  lista.forEach((f, i) => {
    const u = new w.SpeechSynthesisUtterance(f);
    if (voz) u.voice = voz;
    u.lang = voz?.lang ?? 'es-MX';
    u.rate = 1.04;
    u.pitch = 0.95;
    if (i === 0) u.onstart = () => alHablar?.(true);
    const fin = () => {
      pendientes -= 1;
      if (pendientes <= 0 || cancelado) {
        alHablar?.(false);
        resolver();
      }
    };
    u.onend = fin;
    u.onerror = fin;
    w.speechSynthesis.speak(u);
  });
  return {
    terminado,
    cancelar: () => {
      cancelado = true;
      w.speechSynthesis.cancel();
      alHablar?.(false);
      resolver();
    },
  };
}

// --- Escucha con paciencia (2026-12-06) -----------------------------------------------------------
// Antes se cortaba a los 1.2 s de silencio y, en tablet y celular, el navegador además apaga el
// dictado en cuanto haces una pausa: si te quedabas pensando, Marga se llevaba media idea. Ahora:
//  - espera más (y todavía más si te quedaste en "y…", "que…", "este…"),
//  - si el navegador apaga el dictado mientras sigues en tu turno, lo vuelve a encender y junta el texto,
//  - tocar el orbe sigue mandando al instante, para no esperar cuando ya terminaste.

/** Cuánto silencio esperar antes de mandar, según la preferencia (ms). */
export const PAUSAS = { corta: 1500, normal: 2500, larga: 4000 };
/** Tope de una sola intervención, para no quedarse escuchando la oficina sin fin. */
export const MAX_INTERVENCION_MS = 90_000;

// Palabras con las que nadie termina una idea: si la última es una de estas, sigue pensando.
const SIN_TERMINAR = new Set(
  ('y e o u ni que de del a al en con por para pero porque pues entonces como cuando donde si sino '
    + 'el la los las un una unos unas mi tu su sus este esta esto ese esa eh em mmm ehh osea o sea '
    + 'también más menos muy cuál cual qué cuánto cuánta cuántos cuántas').split(' '),
);

/**
 * Silencio que se espera tras lo último que se oyó. Si la frase quedó colgando ("las ventas de…",
 * "y este…") se espera el doble, sin pasar de 6 s.
 */
export function pausaPara(texto, pausaMs = PAUSAS.normal) {
  const ultima = String(texto ?? '').toLowerCase().replace(/[.,;:!¡¿?…]+$/g, '').trim().split(/\s+/).pop() ?? '';
  return ultima && SIN_TERMINAR.has(ultima) ? Math.min(pausaMs * 2, 6000) : pausaMs;
}

/** Tablet o celular (incluido el iPad que se presenta como Mac). */
export function esMovil(n = nav()?.navigator) {
  if (!n) return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(n.userAgent ?? '') || (/Macintosh/.test(n.userAgent ?? '') && n.maxTouchPoints > 1);
}

/**
 * Escucha una intervención completa. Termina cuando dejas de hablar `pausaMs` (ver pausaPara), si no
 * dices nada en `esperaMs`, o al llamar `detener()` (mandar ya). Devuelve `{ resultado, detener }`;
 * `resultado` se cumple con el texto ('' si no se oyó nada) o se rechaza con un mensaje en español.
 */
export function escuchar({ alParcial, pausaMs = PAUSAS.normal, esperaMs = 9000, maxMs = MAX_INTERVENCION_MS } = {}) {
  const w = nav();
  const Rec = w && (w.SpeechRecognition || w.webkitSpeechRecognition);
  if (!Rec) return { resultado: Promise.reject(new Error('Este navegador no escucha. Usa Chrome o Edge.')), detener: () => {} };
  const movil = esMovil();
  let rec = null;
  let previas = ''; // lo que se juntó en encendidos anteriores del dictado
  let sesion = ''; // lo de este encendido
  let terminado = false;
  let timerPausa = null;
  let reinicios = 0;
  let resolver;
  let rechazar;
  const resultado = new Promise((res, rej) => {
    resolver = res;
    rechazar = rej;
  });
  const texto = () => `${previas} ${sesion}`.replace(/\s+/g, ' ').trim();
  const limpiar = () => {
    clearTimeout(timerPausa);
    clearTimeout(timerEspera);
    clearTimeout(timerMax);
  };
  const cerrar = () => {
    if (terminado) return;
    terminado = true;
    limpiar();
    try {
      rec?.abort();
    } catch {
      /* ya estaba detenido */
    }
    resolver(texto());
  };
  const timerEspera = setTimeout(() => !texto() && cerrar(), esperaMs);
  const timerMax = setTimeout(cerrar, maxMs);

  const encender = () => {
    rec = new Rec();
    rec.lang = 'es-MX';
    rec.interimResults = true;
    // En Android el modo continuo repite frases; ahí se escucha por tramos y se vuelve a encender.
    rec.continuous = !movil;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      // Se rearma completo cada vez: más seguro que sumar por índice en los navegadores móviles.
      let t = '';
      for (let i = 0; i < e.results.length; i++) t += ` ${e.results[i][0].transcript}`;
      sesion = t;
      const ahora = texto();
      alParcial?.(ahora);
      clearTimeout(timerPausa);
      timerPausa = setTimeout(cerrar, pausaPara(ahora, pausaMs));
    };
    rec.onerror = (e) => {
      if (terminado) return;
      // Silencio o corte del propio navegador: no es error, onend decide si sigue escuchando.
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        terminado = true;
        limpiar();
        rechazar(new Error('Dale permiso al micrófono para platicar con Marga.'));
        return;
      }
      // Red o micrófono ocupado: si ya dijiste algo, se manda; si no, se avisa.
      if (texto()) return cerrar();
      terminado = true;
      limpiar();
      rechazar(new Error('No pude escucharte. Revisa el micrófono.'));
    };
    rec.onend = () => {
      if (terminado) return;
      // El navegador apagó el dictado (pausa en tablet/celular, o su límite): sigue tu turno.
      previas = texto();
      sesion = '';
      if (reinicios++ > 60) return cerrar();
      try {
        encender();
      } catch {
        cerrar();
      }
    };
    rec.start();
  };

  try {
    encender();
  } catch {
    cerrar();
  }
  return { resultado, detener: cerrar };
}

/**
 * Nivel del micrófono (0 a 1) para animar el orbe mientras escucha. Devuelve `{ nivel, cerrar }` o
 * null si no hay permiso o el navegador no lo deja (el orbe se anima solo, sin el nivel real).
 */
export async function medidorMic() {
  const w = nav();
  try {
    const stream = await w.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const Ctx = w.AudioContext || w.webkitAudioContext;
    const ctx = new Ctx();
    const analizador = ctx.createAnalyser();
    analizador.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analizador);
    const datos = new Uint8Array(analizador.fftSize);
    return {
      nivel() {
        analizador.getByteTimeDomainData(datos);
        let suma = 0;
        for (const v of datos) suma += ((v - 128) / 128) ** 2;
        return Math.min(1, Math.sqrt(suma / datos.length) * 4);
      },
      cerrar() {
        stream.getTracks().forEach((t) => t.stop());
        ctx.close().catch(() => {});
      },
    };
  } catch {
    return null;
  }
}
