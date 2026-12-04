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

/**
 * Escucha una sola intervención. Termina sola cuando dejas de hablar `pausaMs` (por omisión 1.1 s,
 * más rápido que el corte del navegador) o si no dices nada en `esperaMs`. Devuelve
 * `{ resultado, detener }`; `resultado` se cumple con el texto ('' si no se oyó nada) o se rechaza
 * con un mensaje en español (por ejemplo, sin permiso de micrófono).
 */
export function escuchar({ alParcial, pausaMs = 1100, esperaMs = 9000 } = {}) {
  const w = nav();
  const Rec = w && (w.SpeechRecognition || w.webkitSpeechRecognition);
  if (!Rec) return { resultado: Promise.reject(new Error('Este navegador no escucha. Usa Chrome o Edge.')), detener: () => {} };
  const rec = new Rec();
  rec.lang = 'es-MX';
  rec.interimResults = true;
  rec.continuous = true;
  let final = '';
  let parcial = '';
  let terminado = false;
  let timerPausa = null;
  let resolver;
  let rechazar;
  const resultado = new Promise((res, rej) => {
    resolver = res;
    rechazar = rej;
  });
  const cerrar = () => {
    if (terminado) return;
    terminado = true;
    clearTimeout(timerPausa);
    clearTimeout(timerEspera);
    try {
      rec.stop();
    } catch {
      /* ya estaba detenido */
    }
    resolver(`${final} ${parcial}`.replace(/\s+/g, ' ').trim());
  };
  const timerEspera = setTimeout(() => !final && !parcial && cerrar(), esperaMs);
  rec.onresult = (e) => {
    parcial = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) final += ` ${t}`;
      else parcial += t;
    }
    alParcial?.(`${final} ${parcial}`.replace(/\s+/g, ' ').trim());
    clearTimeout(timerPausa);
    timerPausa = setTimeout(cerrar, pausaMs);
  };
  rec.onerror = (e) => {
    if (terminado) return;
    if (e.error === 'no-speech' || e.error === 'aborted') return cerrar();
    terminado = true;
    clearTimeout(timerPausa);
    clearTimeout(timerEspera);
    rechazar(new Error(e.error === 'not-allowed' || e.error === 'service-not-allowed'
      ? 'Dale permiso al micrófono para platicar con Marga.'
      : 'No pude escucharte. Revisa el micrófono.'));
  };
  rec.onend = cerrar;
  try {
    rec.start();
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
