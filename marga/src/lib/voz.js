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
