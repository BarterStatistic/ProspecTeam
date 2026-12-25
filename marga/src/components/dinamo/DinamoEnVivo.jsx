import { confirmar, mostrarError } from '../ui/Dialogo.jsx';
import { useCallback, useEffect, useState } from 'react';
import { Monitor, RefreshCw } from 'lucide-react';
import Modal from '../ui/Modal.jsx';
import Button from '../ui/Button.jsx';
import { useData } from '../../context/DataContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { ROLES } from '../../lib/constants.js';
import { estadoEnVivo, hace, LATIDO_MAXIMO_MS, proximaLectura } from '../../lib/dinamo.js';

// Píldora en la barra de Procesos (el detalle se abre en una ventana): si la bandeja de Dinamo está al
// día, botón «Forzar actualización» (reinicia el contador de 30 min) y, para el
// admin, las máquinas conectadas y el intervalo entre lecturas.

const TONO = {
  ok: 'bg-state-success',
  leyendo: 'bg-sky2 animate-pulse',
  apagado: 'bg-ink-faint',
  error: 'bg-state-danger',
};

/** Cada cuánto se vuelve a preguntar por el estado (y más seguido mientras lee). */
const SONDEO_MS = 30 * 1000;
const SONDEO_LEYENDO_MS = 5 * 1000;

export default function DinamoEnVivo() {
  const { dinamo } = useData();
  const { role } = useAuth();
  const admin = role === ROLES.ADMIN;
  const [panel, setPanel] = useState(null);
  const [abierto, setAbierto] = useState(false);
  const [forzando, setForzando] = useState(false);
  const [error, setError] = useState('');
  const [ahora, setAhora] = useState(Date.now());

  const leer = useCallback(async () => {
    try {
      setPanel(await dinamo.panel());
      setError('');
    } catch (err) {
      setError(err.message);
    }
    setAhora(Date.now());
  }, [dinamo]);

  const leyendo = Boolean(panel?.estado?.leyendo || panel?.estado?.solicitud_desde);
  useEffect(() => {
    if (!dinamo) return undefined;
    leer();
    const id = setInterval(leer, leyendo ? SONDEO_LEYENDO_MS : SONDEO_MS);
    return () => clearInterval(id);
  }, [dinamo, leer, leyendo]);

  if (!dinamo) return null;

  const { tono, texto, corto } = error ? estadoEnVivo(null) : estadoEnVivo(panel, ahora);
  const proxima = proximaLectura(panel?.estado);

  async function forzar() {
    setForzando(true);
    try {
      await dinamo.forzar();
      await leer();
    } catch (err) {
      mostrarError(err.message);
    } finally {
      setForzando(false);
    }
  }

  const leida = panel?.estado?.ultima_sync;
  const siguiente = corto
    ? leida && `Última lectura: ${hace(leida, ahora)}. Las tarjetas muestran lo de ese momento.`
    : proxima && !leyendo && `Siguiente lectura ${aFuturo(proxima, ahora)}`;
  return (
    <>
      <div className="flex items-center rounded-full bg-white/[0.06] text-xs">
        <button
          type="button"
          onClick={() => setAbierto(true)}
          title={[texto, siguiente].filter(Boolean).join(' · ')}
          className="flex min-h-[32px] items-center gap-2 rounded-l-full pl-3 pr-2 text-ink-muted transition hover:text-ink tactil:min-h-[44px]"
        >
          <span className={`h-2 w-2 shrink-0 rounded-full ${TONO[tono]}`} aria-hidden="true" />
          {corto ? (
            <span className="flex flex-col text-left leading-tight xl:flex-row xl:gap-1.5">
              <span className="font-medium text-ink">Dinamo</span>
              <span className={tono === 'error' ? 'font-medium text-state-danger' : ''}>
                {leida && <span className="hidden xl:inline">Leída </span>}
                {corto}
              </span>
            </span>
          ) : (
            <>
              <span className="font-medium text-ink">Dinamo</span>
              <span className="hidden max-w-[190px] truncate xl:inline">{texto}</span>
            </>
          )}
        </button>
        <button
          type="button"
          onClick={forzar}
          disabled={forzando || leyendo}
          aria-label="Forzar actualización de Dinamo"
          title="Forzar actualización"
          className="grid min-h-[32px] w-9 place-items-center rounded-r-full border-l border-white/10 text-sky2-light transition hover:bg-white/10 disabled:opacity-60 tactil:min-h-[44px] tactil:w-11"
        >
          <RefreshCw size={15} className={leyendo ? 'animate-spin' : ''} />
        </button>
      </div>
      <Modal open={abierto} onClose={() => setAbierto(false)} title="Dinamo en vivo" size="lg">
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-sm text-ink-muted">
            <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${TONO[tono]}`} aria-hidden="true" />
            <span className="text-ink">{texto}</span>
            {siguiente && <span className="block text-xs text-ink-faint">{siguiente}</span>}
          </p>
          <Button variant="outline" onClick={forzar} disabled={forzando || leyendo}>
            <RefreshCw size={16} className={leyendo ? 'animate-spin' : ''} /> Forzar actualización
          </Button>
        </div>
        {admin && panel && (
          <section className="mt-4 border-t border-white/[0.08] pt-4">
            <h4 className="flex items-center gap-2 font-head text-base font-bold text-ink"><Monitor size={17} className="text-sky2" /> Máquinas</h4>
            <PanelMaquinas panel={panel} ahora={ahora} onCambio={leer} />
          </section>
        )}
      </Modal>
    </>
  );
}

/** «en 12 min» / «en un momento». */
function aFuturo(iso, ahora) {
  const min = Math.ceil((Date.parse(iso) - ahora) / 60000);
  if (min <= 1) return 'en un momento';
  if (min < 60) return `en ${min} min`;
  return `en ${Math.floor(min / 60)} h ${min % 60} min`;
}

function PanelMaquinas({ panel, ahora, onCambio }) {
  const { dinamo } = useData();
  const [intervalo, setIntervalo] = useState(String(panel.estado?.intervalo_min ?? 30));
  const [guardando, setGuardando] = useState(false);

  async function guardarIntervalo(e) {
    e.preventDefault();
    const n = Number(intervalo);
    if (!Number.isInteger(n) || n < 1 || n > 1440) return mostrarError('El intervalo va de 1 a 1440 minutos.');
    setGuardando(true);
    try {
      await dinamo.intervalo(n);
      await onCambio();
    } catch (err) {
      mostrarError(err.message);
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarActiva(maquina) {
    const accion = maquina.activo ? 'Revocar' : 'Reactivar';
    if (!(await confirmar(`¿${accion} la máquina «${maquina.nombre}»?`, { titulo: `${accion} máquina`, accion, peligro: maquina.activo }))) return;
    try {
      await dinamo.maquinaActiva(maquina.id, !maquina.activo);
      await onCambio();
    } catch (err) {
      mostrarError(err.message);
    }
  }

  return (
    <div className="mt-2 space-y-3 rounded-xl bg-navy-900/50 p-3 text-xs">
      <form onSubmit={guardarIntervalo} className="flex flex-wrap items-center gap-2">
        <label htmlFor="dinamo-intervalo" className="text-ink-muted">
          Leer la bandeja cada
        </label>
        <input
          id="dinamo-intervalo"
          type="number"
          min={1}
          max={1440}
          value={intervalo}
          onChange={(e) => setIntervalo(e.target.value)}
          className="w-20 rounded-md border border-white/10 bg-navy-800 px-2 py-1 font-cifra text-ink"
        />
        <span className="text-ink-muted">min (24 h al día)</span>
        <button
          type="submit"
          disabled={guardando || intervalo === String(panel.estado?.intervalo_min)}
          className="rounded-full bg-gold/20 px-3 py-1 font-medium tactil:min-h-[44px] text-gold transition hover:bg-gold/30 disabled:opacity-40"
        >
          Guardar
        </button>
      </form>

      {panel.agentes.length === 0 ? (
        <p className="text-ink-faint">
          Ninguna máquina dada de alta. Instala el agente con la línea del README de bandeja-dinamo.
        </p>
      ) : (
        <ul className="divide-y divide-white/5">
          {panel.agentes.map((m) => {
            const viva = m.activo && m.ultimo_latido && ahora - Date.parse(m.ultimo_latido) < LATIDO_MAXIMO_MS;
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span
                  className={`h-2 w-2 rounded-full ${viva ? 'bg-state-success' : m.activo ? 'bg-ink-faint' : 'bg-state-danger'}`}
                  aria-hidden="true"
                />
                <span className="font-medium text-ink">{m.nombre || m.id}</span>
                <span className="font-cifra text-ink-faint">{m.version ?? '—'}</span>
                <span className="text-ink-faint">
                  {!m.activo ? 'Revocada' : viva ? 'Conectada' : `Sin latido ${m.ultimo_latido ? hace(m.ultimo_latido, ahora) : ''}`}
                  {m.ultima_sync && ` · leyó ${hace(m.ultima_sync, ahora)}`}
                </span>
                {m.ultimo_error && <span className="w-full truncate text-state-danger">{m.ultimo_error}</span>}
                <button
                  type="button"
                  onClick={() => cambiarActiva(m)}
                  className={`ml-auto rounded-md px-2.5 py-1 font-medium transition tactil:min-h-[44px] hover:bg-white/5 ${
                    m.activo ? 'text-state-danger' : 'text-sky2-light'
                  }`}
                >
                  {m.activo ? 'Revocar' : 'Reactivar'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
