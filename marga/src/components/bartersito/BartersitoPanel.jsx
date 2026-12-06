import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioLines, Maximize2, Mic, MicOff, Minimize2, Send, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useData } from '../../context/DataContext.jsx';
import { store, storeMode } from '../../lib/store/index.js';
import { canUsarBartersito } from '../../lib/permissions.js';
import {
  borrarConversacion, cargarConversacion, guardarConversacion, preguntarBartersito, saludoDelDia, SALUDO,
  SUGERENCIAS, SUGERENCIAS_CONVERSACION, textoParaVoz,
} from '../../lib/bartersito.js';
import { cargarResumen } from '../../lib/resumenDia.js';
import { cargarBandeja, CLASE_ACCION, contarPendientes } from '../../lib/agencia.js';
import { sinAtender } from '../../lib/seguimiento.js';
import { callar, dictar, leer, puedeDictar, puedeLeer } from '../../lib/voz.js';
import Bloques, { Grafica, Visor } from './Bloques.jsx';
import ConversacionVoz from './ConversacionVoz.jsx';
import { MargaMini } from './MargaOrbe.jsx';

const LEER_CLAVE = 'marga.bartersito.leer';
// Marga abre directo en conversación por voz; si te sales a escribir, se recuerda en este dispositivo.
const VOZ_AUTO_CLAVE = 'marga.voz.auto';
const vozAutomatica = () => globalThis.localStorage?.getItem(VOZ_AUTO_CLAVE) !== '0';
const recordarVozAutomatica = (si) => globalThis.localStorage?.setItem(VOZ_AUTO_CLAVE, si ? '1' : '0');

/** Texto con **negritas** y saltos de línea (lo que escribe el agente), sin HTML. */
function Texto({ texto }) {
  return (
    <p className="whitespace-pre-line">
      {String(texto)
        .split(/(\*\*[^*]+\*\*)/g)
        .map((t, i) => (t.startsWith('**') && t.endsWith('**') ? <strong key={i} className="font-semibold">{t.slice(2, -2)}</strong> : t))}
    </p>
  );
}

const hora = (ms) => (ms ? new Date(ms).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' }) : '');

/**
 * Marga, la asistente (por dentro es Bartersito, el mismo agente de Telegram, con las mismas
 * herramientas). Solo para el administrador: AppShell no lo monta para otros roles y aquí se
 * vuelve a comprobar por si alguien lo reutiliza.
 *
 * Dos tamaños:
 * - Rápido: panel a la derecha (computadora) o pantalla completa (celular).
 * - Modo conversación (botón ⤢): ocupa la pantalla, arranca con cómo va el día, enseña tablas,
 *   cifras, gráficas, imágenes, resúmenes y entregables, deja decidir con botones dentro de la
 *   plática, se puede dictar y escuchar, y avisa en vivo cuando Marga propone algo nuevo.
 *   Las acciones siguen la regla de siempre: nada se hace sin el «sí» de Braulio.
 * - Conversación por voz (botón de ondas): manos libres, con el orbe de Marga. Hablas, contesta en
 *   voz alta corto y vuelve a escucharte sola (ConversacionVoz.jsx). El chat conserva su modo de
 *   audio de siempre: dictar y leer en voz alta.
 */
export default function BartersitoPanel({ open, onClose }) {
  const { role } = useAuth();
  const { clients } = useData();
  const [amplio, setAmplio] = useState(true); // Marga siempre abre en conversación
  const [voz, setVoz] = useState(false); // conversación por voz manos libres
  const [mensajes, setMensajes] = useState(() => {
    const guardados = cargarConversacion();
    return guardados.length ? guardados : [{ de: 'bot', texto: SALUDO, efimero: true }];
  });
  const [texto, setTexto] = useState('');
  const [esperando, setEsperando] = useState(false);
  const [escuchando, setEscuchando] = useState(false);
  const [leerEnVoz, setLeerEnVoz] = useState(() => globalThis.localStorage?.getItem(LEER_CLAVE) === '1');
  const [imagen, setImagen] = useState(null);
  const [saludos, setSaludos] = useState(0); // sube para volver a saludar (nueva plática)
  const finRef = useRef(null);
  const inputRef = useRef(null);
  const detenerRef = useRef(null);
  const saludadoRef = useRef(-1);
  const accionesVistasRef = useRef(null);
  const mensajesRef = useRef(mensajes);
  mensajesRef.current = mensajes;

  const puedeUsar = canUsarBartersito(role);
  const calientesSinAtender = useMemo(() => (clients ?? []).filter((c) => sinAtender(c)).length, [clients]);

  useEffect(() => guardarConversacion(mensajes), [mensajes]);

  useEffect(() => {
    if (open) finRef.current?.scrollIntoView({ block: 'end' });
  }, [open, mensajes, esperando, amplio]);

  useEffect(() => {
    if (open && !voz && window.innerWidth >= 768) inputRef.current?.focus();
  }, [open, amplio, voz]);

  // Al abrir, Marga queda en conversación activa: por voz, manos libres, si el dispositivo puede
  // dictar (abrirla es un toque o una tecla, así que el navegador deja usar el micrófono).
  // Al cerrar: deja de escuchar y de hablar.
  useEffect(() => {
    if (open) {
      setAmplio(true);
      setVoz(puedeDictar() && vozAutomatica());
    } else {
      detenerRef.current?.();
      callar();
      setVoz(false);
    }
  }, [open]);

  // Saludo con las cifras del día (sin gastar IA) al abrir el modo conversación.
  useEffect(() => {
    if (!open || !amplio || !puedeUsar || saludadoRef.current === saludos) return undefined;
    saludadoRef.current = saludos;
    let vivo = true;
    Promise.all([cargarResumen(storeMode, store).catch(() => null), cargarBandeja(storeMode, store).catch(() => null)]).then(
      ([resumen, bandeja]) => {
        if (!vivo) return;
        const r = resumen?.datos ?? null;
        const porDecidir = bandeja?.datos ? contarPendientes(bandeja.datos) : null;
        const saludo = saludoDelDia(r?.alex ? r : null, { porDecidir, sinAtender: calientesSinAtender });
        setMensajes((m) => [...m.filter((x) => !x.efimero), { ...saludo, en: Date.now() }]);
      },
    );
    return () => {
      vivo = false;
    };
  }, [open, amplio, puedeUsar, calientesSinAtender, saludos]);

  // En vivo: cuando Marga propone una acción nueva (desde Telegram, el resumen de la mañana o
  // esta misma plática), aparece aquí con sus botones.
  useEffect(() => {
    if (!open || !amplio || !puedeUsar || typeof store?.escucharAgencia !== 'function') return undefined;
    let vivo = true;
    const revisar = async (avisar) => {
      const b = await cargarBandeja(storeMode, store).catch(() => null);
      if (!vivo || !b?.datos) return;
      const ids = b.datos.acciones.map((a) => a.id);
      if (accionesVistasRef.current && avisar) {
        const enChat = new Set(
          mensajesRef.current.flatMap((m) => (m.bloques ?? []).filter((x) => x.tipo === 'decision' && x.que === 'accion').map((x) => x.id)),
        );
        const nuevas = b.datos.acciones.filter((a) => !accionesVistasRef.current.has(a.id) && !enChat.has(a.id));
        if (nuevas.length) {
          setMensajes((m) => [
            ...m,
            {
              de: 'bot',
              en: Date.now(),
              texto: nuevas.length === 1 ? 'Te propongo esto:' : `Te propongo ${nuevas.length} cosas:`,
              bloques: nuevas.map((a) => ({
                tipo: 'decision', que: 'accion', id: a.id,
                titulo: a.titulo || CLASE_ACCION[a.clase] || 'Acción en Marga', detalle: a.detalle,
              })),
            },
          ]);
        }
      }
      accionesVistasRef.current = new Set([...(accionesVistasRef.current ?? []), ...ids]);
    };
    revisar(false);
    const dejar = store.escucharAgencia((tabla) => tabla === 'bartersito_acciones' && revisar(true));
    return () => {
      vivo = false;
      dejar?.();
    };
  }, [open, amplio, puedeUsar]);

  const enviar = useCallback(
    async (pregunta) => {
      const limpio = String(pregunta ?? '').trim();
      if (!limpio || esperando) return;
      setTexto('');
      callar();
      setMensajes((m) => [...m, { de: 'yo', texto: limpio, en: Date.now() }]);
      setEsperando(true);
      try {
        const r = await preguntarBartersito(limpio, { role, modo: storeMode, store });
        setMensajes((m) => [...m, { de: 'bot', en: Date.now(), ...r }]);
        if (leerEnVoz) leer(textoParaVoz(r.texto));
      } catch (err) {
        setMensajes((m) => [...m, { de: 'bot', en: Date.now(), error: true, texto: err?.message || 'No se pudo enviar el mensaje.' }]);
      } finally {
        setEsperando(false);
      }
    },
    [esperando, role, leerEnVoz],
  );

  function alternarDictado() {
    if (escuchando) {
      detenerRef.current?.();
      return;
    }
    callar();
    const detener = dictar({
      alTexto: (t) => setTexto(t),
      alTerminar: (final) => {
        setEscuchando(false);
        detenerRef.current = null;
        // En modo conversación lo dictado se manda solo: se platica sin tocar el teclado.
        if (final && amplio) enviar(final);
      },
      alError: (msg) => setMensajes((m) => [...m, { de: 'bot', en: Date.now(), error: true, texto: msg }]),
    });
    if (detener) {
      detenerRef.current = detener;
      setEscuchando(true);
    }
  }

  function alternarVoz() {
    const nuevo = !leerEnVoz;
    setLeerEnVoz(nuevo);
    globalThis.localStorage?.setItem(LEER_CLAVE, nuevo ? '1' : '0');
    if (!nuevo) callar();
  }

  function platicarPorVoz() {
    recordarVozAutomatica(true);
    detenerRef.current?.();
    callar();
    setAmplio(true);
    setVoz(true);
  }

  const agregarMensaje = useCallback((m) => setMensajes((lista) => [...lista, m]), []);

  function nuevaPlatica() {
    borrarConversacion();
    callar();
    setMensajes([{ de: 'bot', texto: SALUDO, efimero: true }]);
    setSaludos((n) => n + 1);
  }

  // Lo que se decide dentro de la plática queda escrito, para que se lea igual al volver.
  const alDecidir = useCallback(({ tipo, id, accion, ok, texto: t, titulo }) => {
    setMensajes((m) => [
      ...m,
      { de: 'yo', en: Date.now(), nota: true, texto: `${ok ? '✔' : '✖'} ${accion} ${tipo} #${id}${titulo ? ` · ${titulo}` : ''}` },
      { de: 'bot', en: Date.now(), nota: true, texto: t },
    ]);
  }, []);

  if (!open || !puedeUsar) return null;

  const ultimoBot = [...mensajes].reverse().find((m) => m.de === 'bot');
  const sugerenciasBot = ultimoBot?.bloques?.find((b) => b.tipo === 'sugerencias')?.items ?? [];
  const sugerencias = sugerenciasBot.length ? sugerenciasBot : amplio ? SUGERENCIAS_CONVERSACION : SUGERENCIAS;
  const dictable = puedeDictar();
  const lectura = puedeLeer();

  const boton = 'grid h-10 w-10 place-items-center rounded-[10px] text-ink-muted transition hover:bg-navy-700 hover:text-ink';

  return (
    <aside
      role="dialog"
      aria-label={voz ? 'Conversación por voz con Marga' : amplio ? 'Conversación con Marga' : 'Chat con Marga'}
      className={`m-panel-in fixed inset-y-0 right-0 z-[45] flex w-full flex-col border-white/[0.08] bg-navy-800 shadow-card ${
        amplio ? 'md:left-0' : 'md:w-[380px] md:border-l'
      }`}
    >
      <header className="flex items-center gap-1.5 border-b border-white/[0.08] py-3 pl-3.5 pr-2">
        <MargaMini size={30} activo={esperando} className="mr-1" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">{voz ? 'Marga · por voz' : amplio ? 'Marga · conversación' : 'Marga'}</p>
          <p className="truncate text-[11.5px] text-ink-faint">
            {voz
              ? 'Habla con naturalidad: te escucha sola'
              : esperando
                ? 'Pensando… (consulta la base y Meta, puede tardar)'
                : escuchando
                  ? 'Te escucho…'
                  : 'Tu asistente de ProspecTeam, la misma de Telegram'}
          </p>
        </div>
        {dictable && !voz && (
          <button onClick={platicarPorVoz} aria-label="Conversación por voz" title="Platicar por voz, manos libres" className={`${boton} text-sky2`}>
            <AudioLines size={18} />
          </button>
        )}
        {amplio && !voz && (
          <button onClick={nuevaPlatica} aria-label="Nueva plática" title="Borrar la plática de esta pantalla (Marga conserva su memoria)" className={boton}>
            <Trash2 size={17} />
          </button>
        )}
        {lectura && !voz && (
          <button
            onClick={alternarVoz}
            aria-label={leerEnVoz ? 'No leer en voz alta' : 'Leer respuestas en voz alta'}
            aria-pressed={leerEnVoz}
            title={leerEnVoz ? 'Leyendo en voz alta' : 'Leer en voz alta'}
            className={`${boton} ${leerEnVoz ? 'text-sky2' : ''}`}
          >
            {leerEnVoz ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        )}
        <button
          onClick={() => {
            setVoz(false);
            setAmplio((v) => !v);
          }}
          aria-label={amplio ? 'Modo rápido' : 'Modo conversación'}
          title={amplio ? 'Volver al panel' : 'Modo conversación'}
          className={boton}
        >
          {amplio ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
        <button onClick={onClose} aria-label="Cerrar" className={boton}>
          <X size={19} />
        </button>
      </header>

      {voz ? (
        <ConversacionVoz role={role} onMensaje={agregarMensaje} onAmpliar={setImagen} onDecidida={alDecidir} onSalir={() => {
          recordarVozAutomatica(false);
          setVoz(false);
        }} />
      ) : (
      <>
      <div className="min-h-0 flex-1 overflow-y-auto" aria-live="polite">
        <div className={`mx-auto flex flex-col gap-2 p-3.5 ${amplio ? 'max-w-3xl md:py-6' : ''}`}>
          {mensajes.map((m, i) =>
            m.de === 'yo' ? (
              <div
                key={i}
                className={`max-w-[88%] self-end rounded-[14px] rounded-br-[4px] px-3 py-2 text-[13.5px] ${
                  m.nota ? 'bg-navy-700 text-ink-muted' : 'bg-gold text-navy-900'
                }`}
              >
                {m.texto}
              </div>
            ) : (
              <div
                key={i}
                className={`min-w-0 self-start rounded-[14px] rounded-bl-[4px] bg-navy-700 px-3 py-2 text-[13.5px] ${
                  m.error ? 'text-state-danger' : 'text-ink'
                } ${m.bloques?.some((b) => b.tipo !== 'sugerencias') ? 'w-full max-w-full' : 'max-w-[90%]'}`}
              >
                <Texto texto={m.texto} />
                {m.grafica && <Grafica filas={m.grafica} />}
                <Bloques bloques={m.bloques} onAmpliar={setImagen} onDecidida={alDecidir} />
                {amplio && m.en && <p className="mt-1 text-right text-[10.5px] text-ink-faint">{hora(m.en)}</p>}
              </div>
            ),
          )}
          {esperando && (
            <div className="flex items-center gap-1 self-start rounded-[14px] bg-navy-700 px-3 py-2.5" aria-label="Marga está escribiendo">
              {[0, 1, 2].map((n) => (
                <span key={n} className="h-1.5 w-1.5 animate-bounce rounded-full bg-ink-faint" style={{ animationDelay: `${n * 120}ms` }} />
              ))}
            </div>
          )}
          <div ref={finRef} />
        </div>
      </div>

      <div className={`w-full ${amplio ? 'mx-auto max-w-3xl' : ''}`}>
        <div className="m-noscrollbar flex gap-1.5 overflow-x-auto px-3.5 pb-2">
          {sugerencias.map((s) => (
            <button
              key={s}
              onClick={() => enviar(s)}
              disabled={esperando}
              className="shrink-0 rounded-full border border-white/[0.08] bg-navy-900 px-3 py-1.5 text-xs font-medium text-ink-muted transition hover:text-ink disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            enviar(texto);
          }}
          className="flex gap-2 border-t border-white/[0.08] px-3.5 pt-2.5"
          style={{ paddingBottom: 'calc(12px + env(safe-area-inset-bottom))' }}
        >
          {dictable && (
            <button
              type="button"
              onClick={alternarDictado}
              aria-label={escuchando ? 'Dejar de dictar' : 'Dictar'}
              aria-pressed={escuchando}
              title={amplio ? 'Háblale: lo que digas se manda solo' : 'Dictar'}
              className={`grid h-11 w-11 shrink-0 place-items-center rounded-[11px] border transition ${
                escuchando
                  ? 'animate-pulse border-state-danger bg-state-danger/15 text-state-danger'
                  : 'border-white/[0.08] bg-navy-900 text-ink-muted hover:text-ink'
              }`}
            >
              {escuchando ? <MicOff size={17} /> : <Mic size={17} />}
            </button>
          )}
          <input
            ref={inputRef}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={amplio ? 'Platícale: pídele datos, tablas, imágenes o que haga algo…' : 'Escríbele a Marga…'}
            aria-label="Mensaje"
            autoComplete="off"
            className="h-11 min-w-0 flex-1 rounded-[11px] border border-white/[0.08] bg-navy-900 px-3 text-base text-ink outline-none placeholder:text-ink-faint focus:border-sky2"
          />
          <button
            type="submit"
            aria-label="Enviar"
            disabled={esperando}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-gold text-navy-900 transition disabled:opacity-50"
          >
            <Send size={17} />
          </button>
        </form>
      </div>
      </>
      )}
      <Visor imagen={imagen} onClose={() => setImagen(null)} />
    </aside>
  );
}
