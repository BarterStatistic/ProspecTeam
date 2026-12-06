import { useEffect, useRef, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { store, storeMode } from '../../lib/store/index.js';
import { preguntarBartersito, textoParaVoz } from '../../lib/bartersito.js';
import { conMarcaVoz, ESTADO_INICIAL, esDespedida, LEYENDA, siguiente } from '../../lib/conversacionVoz.js';
import { escuchar, esMovil, hablar, medidorMic, PAUSAS } from '../../lib/voz.js';
import MargaOrbe from './MargaOrbe.jsx';
import Bloques from './Bloques.jsx';

const DESPEDIDA = 'Va. Aquí estoy cuando me necesites.';

// Cuánto esperar en silencio antes de mandar lo que dijiste; se recuerda en este dispositivo.
const CLAVE_ESPERA = 'marga.voz.espera';
const OPCIONES_ESPERA = [
  { id: 'corta', label: 'Rápido' },
  { id: 'normal', label: 'Normal' },
  { id: 'larga', label: 'Con calma' },
];
function esperaGuardada() {
  try {
    const v = globalThis.localStorage?.getItem(CLAVE_ESPERA);
    return PAUSAS[v] ? v : 'normal';
  } catch {
    return 'normal';
  }
}

/**
 * Conversación por voz con Marga, manos libres: hablas, se corta sola cuando te callas, Marga piensa,
 * te contesta en voz alta y vuelve a escucharte. Las tablas, cifras e imágenes de su respuesta se
 * quedan en pantalla debajo del orbe, con sus botones para decidir.
 *
 * Todo lo que se dice se agrega a la misma plática del chat (`onMensaje`), sin la marca de voz.
 */
export default function ConversacionVoz({ role, onMensaje, onAmpliar, onDecidida, onSalir }) {
  const [s, setS] = useState(ESTADO_INICIAL);
  const [parcial, setParcial] = useState('');
  const [dicho, setDicho] = useState('');
  const [ultima, setUltima] = useState(null);
  const [aviso, setAviso] = useState('');
  const [espera, setEspera] = useState(esperaGuardada);
  const esperaRef = useRef(espera);
  esperaRef.current = espera;
  const orbeRef = useRef(null);
  const escuchaRef = useRef(null);
  const respuestaRef = useRef(null);
  const despedidaRef = useRef(false);
  const estadoRef = useRef(s.estado);
  estadoRef.current = s.estado;
  const onMensajeRef = useRef(onMensaje);
  onMensajeRef.current = onMensaje;

  const ir = (evento) => setS((a) => siguiente(a, evento));

  // El ciclo: cada estado hace lo suyo y al terminar pasa al siguiente.
  useEffect(() => {
    let vivo = true;
    if (s.estado === 'escuchando') {
      setParcial('');
      const e = escuchar({ alParcial: (t) => vivo && setParcial(t), pausaMs: PAUSAS[esperaRef.current] });
      escuchaRef.current = e;
      e.resultado
        .then((t) => {
          if (!vivo) return;
          if (t) {
            setDicho(t);
            onMensajeRef.current?.({ de: 'yo', texto: t, en: Date.now() });
          }
          ir({ tipo: 'oido', texto: t });
        })
        .catch((err) => {
          if (!vivo) return;
          setAviso(err?.message || 'No pude escucharte.');
          ir({ tipo: 'error' });
        });
      return () => {
        vivo = false;
        escuchaRef.current = null;
        e.detener();
      };
    }

    if (s.estado === 'pensando') {
      const pregunta = dicho;
      const contestar = (r) => {
        respuestaRef.current = r;
        onMensajeRef.current?.({ de: 'bot', en: Date.now(), ...r });
        if (!vivo) return;
        setUltima(r);
        ir({ tipo: 'respuesta' });
      };
      if (esDespedida(pregunta)) {
        // Despedirse no necesita ir a la IA: contesta al instante.
        despedidaRef.current = true;
        contestar({ texto: DESPEDIDA });
      } else {
        preguntarBartersito(conMarcaVoz(pregunta), { role, modo: storeMode, store })
          .then(contestar)
          .catch((err) => contestar({ texto: err?.message || 'No pude contestar. Intenta de nuevo.', error: true }));
      }
      return () => {
        vivo = false;
      };
    }

    if (s.estado === 'hablando') {
      const h = hablar(textoParaVoz(respuestaRef.current?.texto));
      h.terminado.then(() => vivo && ir({ tipo: 'fin_habla', despedida: despedidaRef.current }));
      return () => {
        vivo = false;
        h.cancelar();
      };
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s]);

  // El orbe crece con tu voz mientras escucha (sin esto, solo respira). En tablet y celular no: abrir
  // el micrófono dos veces (medidor + dictado) hace que el dictado tarde o se corte.
  useEffect(() => {
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches || esMovil()) return undefined;
    let medidor = null;
    let cuadro = 0;
    let vivo = true;
    medidorMic().then((m) => {
      if (!vivo) return m?.cerrar();
      medidor = m;
      const animar = () => {
        const n = medidor && estadoRef.current === 'escuchando' ? medidor.nivel() : 0;
        orbeRef.current?.style.setProperty('--nivel', n.toFixed(3));
        cuadro = requestAnimationFrame(animar);
      };
      if (medidor) animar();
    });
    return () => {
      vivo = false;
      cancelAnimationFrame(cuadro);
      medidor?.cerrar();
    };
  }, []);

  function cambiarEspera(id) {
    setEspera(id);
    try {
      globalThis.localStorage?.setItem(CLAVE_ESPERA, id);
    } catch {
      /* sin almacenamiento: vale solo por esta vez */
    }
  }

  function tocar() {
    if (s.estado === 'escuchando') {
      // Si ya dijiste algo, lo manda ya; si no, pausa.
      if (parcial) escuchaRef.current?.detener();
      else ir({ tipo: 'pausar' });
      return;
    }
    if (s.estado === 'terminada') despedidaRef.current = false;
    setAviso('');
    ir({ tipo: 'tocar' });
  }

  const leyenda = aviso || LEYENDA[s.estado];
  const mostrarDicho = s.estado === 'escuchando' ? parcial : dicho;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 pb-6 pt-10 md:pt-14">
          <MargaOrbe ref={orbeRef} estado={s.estado} onClick={tocar} />
          <p className="mt-8 text-[26px] font-semibold tracking-tight text-ink">Marga</p>
          <p className={`mt-1 text-center text-sm ${aviso ? 'text-state-danger' : 'text-ink-muted'}`} aria-live="polite">
            {leyenda}
          </p>

          {s.estado === 'escuchando' && parcial && (
            <p className="mt-1 text-center text-xs text-ink-muted">¿Ya terminaste? Toca el círculo para mandarlo.</p>
          )}

          {mostrarDicho && (
            <p className="mt-6 max-w-xl text-center text-lg leading-snug text-ink/90">“{mostrarDicho}”</p>
          )}

          {ultima && s.estado !== 'pensando' && (
            <div
              className={`mt-6 w-full rounded-[14px] bg-navy-700 px-3.5 py-3 text-[14px] ${ultima.error ? 'text-state-danger' : 'text-ink'}`}
            >
              <p className="whitespace-pre-line">{String(ultima.texto ?? '').replace(/\*\*/g, '')}</p>
              <Bloques bloques={ultima.bloques} onAmpliar={onAmpliar} onDecidida={onDecidida} />
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1.5 px-3.5 pb-2 text-xs text-ink-muted" role="radiogroup" aria-label="Cuánto espera Marga cuando te quedas callado">
        <span className="mr-1">Esperar al terminar:</span>
        {OPCIONES_ESPERA.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={espera === o.id}
            onClick={() => cambiarEspera(o.id)}
            className={`h-8 rounded-full border px-3 transition ${espera === o.id ? 'border-gold/60 bg-gold/15 text-ink' : 'border-white/[0.08] bg-navy-900 hover:text-ink'}`}
          >
            {o.label}
          </button>
        ))}
      </div>

      <div className="flex justify-center border-t border-white/[0.08] px-3.5 pt-2.5" style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom))' }}>
        <button
          type="button"
          onClick={onSalir}
          className="inline-flex h-11 items-center gap-2 rounded-[11px] border border-white/[0.08] bg-navy-900 px-4 text-sm font-medium text-ink-muted transition hover:text-ink"
        >
          <MessageSquareText size={17} /> Terminar y volver al chat
        </button>
      </div>
    </div>
  );
}
