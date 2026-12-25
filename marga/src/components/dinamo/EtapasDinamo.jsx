import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleCheck, CircleDashed, CircleX, RefreshCw, TriangleAlert } from 'lucide-react';
import Modal from '../ui/Modal.jsx';
import { useData } from '../../context/DataContext.jsx';
import {
  comentariosBNC, diaCorto, ETAPA_NOMBRE, ETAPAS, ESTADO_ETAPA_NOMBRE, estadoEtapa, formatoFecha, hace, lecturaTarjeta, oracion,
} from '../../lib/dinamo.js';

// Lo que la máquina leyó de Dinamo, dentro de la tarjeta de Procesos: qué hay
// que corregir y por qué, y las 7 etapas con los colores de su leyenda.
// Tocarlo abre el detalle (buró, visitas, call center, evaluación).

const PUNTO = {
  ok: 'bg-state-success text-navy-900',
  proceso: 'bg-sky2 text-navy-900',
  correccion: 'bg-state-warning text-navy-900',
  rechazado: 'bg-state-danger text-navy-900',
  vacio: 'border border-white/20 bg-transparent',
};
const SIMBOLO = { ok: '✓', proceso: '', correccion: '!', rechazado: '✕', vacio: '' };
const TONO_RESUMEN = {
  autorizado: 'text-state-success',
  proceso: 'text-sky2-light',
  correccion: 'text-state-warning',
  rechazado: 'text-state-danger',
};
const CON_DETALLE = { BNC: 'bnc', VF: 'vf', CC: 'cc', EC: 'ec' };

/** Los 7 pasos en una línea: hechos, donde va y donde hay que corregir. */
function Camino({ credito }) {
  return (
    <span className="-mx-2 mt-2 flex" aria-hidden="true">
      {ETAPAS.map((e, i) => {
        const estado = estadoEtapa(credito.etapas?.[e]);
        const anterior = i > 0 && estadoEtapa(credito.etapas?.[ETAPAS[i - 1]]) === 'ok';
        return (
          <span key={e} className="relative flex min-w-0 flex-1 flex-col items-center gap-1" title={`${ETAPA_NOMBRE[e]}: ${ESTADO_ETAPA_NOMBRE[estado]}`}>
            {i > 0 && <span className={`absolute right-1/2 top-[7px] h-0.5 w-full ${anterior ? 'bg-state-success/60' : 'bg-white/15'}`} />}
            <MarcaEtapa estado={estado} />
            <span className="text-2xs leading-none text-ink-faint">{{ Captura: 'Cap', DOC: 'Doc' }[e] ?? e}</span>
          </span>
        );
      })}
    </span>
  );
}

/** Marca de una etapa: color y símbolo, para no depender solo del color. */
export function MarcaEtapa({ estado, className = 'h-4 w-4 rounded-full' }) {
  const hueco = estado === 'proceso' ? 'border-2 border-sky2 bg-navy-900' : estado === 'vacio' ? 'border border-white/25 bg-navy-900' : PUNTO[estado];
  return (
    <span className={`relative z-[1] flex shrink-0 items-center justify-center text-[12px] font-bold leading-none ${hueco} ${className}`}>
      {SIMBOLO[estado]}
    </span>
  );
}

const ICONO = { correccion: TriangleAlert, rechazado: CircleX, autorizado: CircleCheck, proceso: CircleDashed };
const sinPunto = (t) => String(t ?? '').replace(/\.$/, '');

/** «Referencia 2: no contesta…» con el dato en negritas y su fecha. */
function Pendiente({ p }) {
  return (
    <span className={"line-clamp-3 text-xs text-ink-muted"}>
      {p.que ? <b className="font-semibold text-ink">{p.que}{p.fecha ? ` (${diaCorto(p.fecha)})` : ''}: </b> : p.fecha && <b className="font-semibold text-ink">{diaCorto(p.fecha)}: </b>}
      {sinPunto(p.que ? p.nota.charAt(0).toLowerCase() + p.nota.slice(1) : p.nota) || 'sin comentario'}
    </span>
  );
}

function Falta({ credito, l }) {
  const [primero, ...mas] = l.pendientes;
  const ultimo = l.movimientos[0];
  return (
    <>
      {primero && <span className="mt-0.5 block"><Pendiente p={primero} /></span>}
      {mas.length > 0 && (
        <span className="mt-0.5 block text-xs text-ink-muted">
          {mas.length === 1 ? 'También: ' : `Y ${mas.length} más: `}
          <b className="font-semibold text-ink">{mas.map((p) => p.que ?? ETAPA_NOMBRE[p.etapa]).join(', ')}</b>
        </span>
      )}
      {!primero && ultimo && l.estado === 'proceso' && (
        <span className="mt-0.5 line-clamp-2 text-xs text-ink-muted">
          <b className="font-semibold text-ink">{diaCorto(ultimo.fecha)}: </b>{sinPunto(ultimo.texto)}
        </span>
      )}
      <Camino credito={credito} />
    </>
  );
}

/**
 * Lo que Dinamo dice del crédito, dentro de la tarjeta de Procesos. Primero
 * qué falta y por qué; después los 7 pasos. Todo el bloque abre el detalle.
 */
export default function EtapasDinamo({ folio, credito, noDrag }) {
  const [abierto, setAbierto] = useState(false);
  if (!folio) return null;
  if (!credito) {
    return <p className="mt-2 rounded-lg bg-navy-900/50 px-2.5 py-2 text-2xs text-ink-faint">Folio {folio} · Sin datos de Dinamo</p>;
  }
  const l = lecturaTarjeta(credito);
  const Icon = ICONO[l.estado];

  return (
    <div className="mt-2">
      <button
        type="button"
        {...noDrag}
        onClick={() => setAbierto(true)}
        aria-label={`Ver detalle de Dinamo del folio ${folio}: ${l.titulo}`}
        className="block w-full rounded-lg bg-navy-900/50 px-2.5 py-2 text-left transition hover:bg-navy-900 tactil:min-h-[44px]"
      >
        <span className="flex items-start gap-1.5">
          <Icon size={16} className={`mt-px shrink-0 ${TONO_RESUMEN[l.estado]}`} />
          <span className="min-w-0 flex-1 text-xs font-semibold text-ink">{l.titulo}</span>
        </span>
        <Falta credito={credito} l={l} />
        {/* La hora de lectura está en la barra de Dinamo; aquí solo se avisa si ya salió. */}
        {credito.desaparecido && (
          <span className="mt-1.5 block text-2xs text-ink-faint">
            Ya no está en la bandeja{credito.desaparecioEn ? ` (${hace(credito.desaparecioEn)})` : ''}
          </span>
        )}
      </button>
      {abierto && <DetalleDinamo credito={credito} onClose={() => setAbierto(false)} />}
    </div>
  );
}

// ─── Detalle ────────────────────────────────────────────────────────────────

/**
 * Una lectura más vieja que esto se vuelve a pedir al abrirla. Desde el agente
 * 0.5.0 cada lectura de la bandeja (cada 30 min o al «Forzar») trae también el
 * detalle de todos los créditos, así que normalmente ya está fresco; el margen
 * sobre los 30 min cubre lo que tarda esa lectura completa.
 */
const LECTURA_VIGENTE_MS = 45 * 60 * 1000;

/**
 * Trae el detalle del crédito (todas sus etapas llegan juntas). Si no hay
 * lectura, se la pide a las máquinas y sondea cada 5 s hasta que llegue.
 */
function useDetalle(folio, { desaparecido = false } = {}) {
  const { dinamo } = useData();
  const [estado, setEstado] = useState('cargando'); // cargando | listo | pidiendo | sinDetalle | error
  const [detalle, setDetalle] = useState(null);
  const [error, setError] = useState('');
  const sondeo = useRef(null);

  const parar = () => {
    if (sondeo.current) clearInterval(sondeo.current);
    sondeo.current = null;
  };

  const sondear = useCallback(
    (antes) => {
      parar();
      sondeo.current = setInterval(async () => {
        try {
          const d = (await dinamo.detalle(folio)) ?? {};
          if (d.datos && d.actualizado_en !== antes) {
            antes = d.actualizado_en;
            setDetalle(d);
            setEstado('listo');
          }
          // Sin pedido pendiente ya no hay nada que esperar. Si tampoco hay
          // datos, el servidor canceló el pedido porque Dinamo no tiene
          // enlaces de detalle para este crédito (p. ej. aún en Captura):
          // antes la pantalla se quedaba «Pidiendo…» para siempre.
          if (!d.pendiente) {
            parar();
            if (d.datos) setDetalle(d); // quita el «actualizando…»
            else setEstado('sinDetalle');
          }
        } catch {
          /* reintenta en el próximo sondeo */
        }
      }, 5000);
    },
    [dinamo, folio],
  );

  const pedir = useCallback(async () => {
    setError('');
    try {
      const antes = (await dinamo.detalle(folio))?.actualizado_en ?? null;
      await dinamo.pedirDetalle(folio);
      setEstado((e) => (e === 'listo' ? e : 'pidiendo'));
      setDetalle((d) => (d ? { ...d, pendiente: true } : d));
      sondear(antes);
    } catch (err) {
      setError(err.message);
      setEstado('error');
    }
  }, [dinamo, folio, sondear]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const d = (await dinamo.detalle(folio)) ?? {};
        if (!vivo) return;
        // Un crédito que ya salió de la bandeja de Dinamo no tiene de dónde
        // leerse: se muestra lo último guardado sin pedirlo (antes se pedía en
        // cada apertura, el servidor lo cancelaba y la pantalla se quedaba
        // «actualizando…» para siempre).
        if (desaparecido) {
          setDetalle({ ...d, pendiente: false });
          setEstado(d.datos ? 'listo' : 'sinDetalle');
          return;
        }
        if (d.datos) {
          setDetalle(d);
          setEstado('listo');
          if (d.pendiente) sondear(d.actualizado_en);
          else if (Date.now() - Date.parse(d.actualizado_en) > LECTURA_VIGENTE_MS) await pedir();
        } else await pedir();
      } catch (err) {
        if (!vivo) return;
        setError(err.message);
        setEstado('error');
      }
    })();
    return () => {
      vivo = false;
      parar();
    };
  }, [dinamo, folio, desaparecido, pedir, sondear]);

  return { estado, detalle, error, pedir };
}

function DetalleDinamo({ credito, onClose }) {
  const abribles = Object.keys(CON_DETALLE);
  const [etapa, setEtapa] = useState(() => {
    // Abre en la primera etapa con algo que atender, o en BNC.
    const pendiente = abribles.find((e) => !['ok', 'vacio'].includes(estadoEtapa(credito.etapas?.[e])));
    return pendiente ?? 'BNC';
  });
  const { estado, detalle, error, pedir } = useDetalle(credito.folio, { desaparecido: credito.desaparecido });
  const datos = detalle?.datos?.[CON_DETALLE[etapa]];

  return (
    <Modal open onClose={onClose} title={`Dinamo · Folio ${credito.folio}`} size="lg">
      <div className="space-y-3">
        <div className="text-xs text-ink-muted">
          <div className="font-semibold text-ink">{credito.cliente}</div>
          {[credito.esquema, credito.moto, credito.puntoVenta].filter(Boolean).join(' · ')}
          {credito.fechaCaptura && <> · Captura {credito.fechaCaptura}</>}
        </div>

        <div className="flex flex-wrap gap-1.5" role="tablist">
          {abribles.map((e) => {
            const est = estadoEtapa(credito.etapas?.[e]);
            return (
              <button
                key={e}
                type="button"
                role="tab"
                aria-selected={e === etapa}
                onClick={() => setEtapa(e)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition tactil:min-h-[44px] ${
                  e === etapa ? 'bg-gold/20 text-gold' : 'bg-white/5 text-ink-muted hover:bg-white/10 hover:text-ink'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${PUNTO[est]}`} aria-hidden="true" />
                {ETAPA_NOMBRE[e]}
              </button>
            );
          })}
        </div>

        <div className="min-h-[120px] rounded-xl bg-navy-900/50 p-3 text-xs text-ink" role="tabpanel">
          {estado === 'cargando' && <p className="animate-pulse text-ink-muted">Cargando…</p>}
          {estado === 'pidiendo' && (
            <p className="animate-pulse text-ink-muted">
              Pidiendo el detalle a las máquinas de la agencia. Suele tardar menos de un minuto.
            </p>
          )}
          {estado === 'sinDetalle' && (
            <p className="text-ink-muted">
              {credito.desaparecido
                ? 'Este crédito ya no aparece en la bandeja de Dinamo y no se alcanzó a leer su detalle.'
                : 'Dinamo todavía no tiene detalle para este crédito (buró, visitas, call center o evaluación). Aparecerá en cuanto avance de etapa.'}
            </p>
          )}
          {estado === 'error' && <p className="text-state-danger">{error}</p>}
          {estado === 'listo' && <ContenidoEtapa etapa={etapa} datos={datos} pendiente={detalle?.pendiente} />}
        </div>

        {estado === 'listo' && (
          <div className="flex items-center justify-between gap-2 text-2xs text-ink-faint">
            <span>
              {credito.desaparecido ? 'Ya no está en la bandeja de Dinamo · último leído ' : 'Leído de Dinamo '}
              {hace(detalle.actualizado_en)}
              {detalle.pendiente && ' · actualizando…'}
            </span>
            {!credito.desaparecido && (
              <button
                type="button"
                onClick={pedir}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-sky2-light tactil:min-h-[44px] transition hover:bg-white/5"
              >
                <RefreshCw size={12} /> Volver a leer
              </button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function Estatus({ texto }) {
  const e = String(texto ?? '').toUpperCase();
  const clase =
    e.startsWith('AUTORIZ') || e.startsWith('RECOMENDAD')
      ? 'bg-state-success/15 text-state-success'
      : e.startsWith('RECHAZ') || e.startsWith('NO RECOMENDAD')
        ? 'bg-state-danger/15 text-state-danger'
        : e.startsWith('CORREGIR') || e.startsWith('SOLICITUD')
          ? 'bg-state-warning/15 text-state-warning'
          : e
            ? 'bg-sky2/15 text-sky2-light'
            : 'bg-white/5 text-ink-faint';
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-2xs font-medium ${clase}`}>{texto ? oracion(texto) : 'Sin revisar'}</span>;
}

function Historial({ items }) {
  return (
    <ol className="space-y-2">
      {items.map((h, i) => (
        <li key={i} className="rounded-lg bg-white/5 p-2">
          <div className="mb-1 flex flex-wrap items-center gap-2 text-2xs text-ink-faint">
            <span className="font-medium text-ink-muted">{h.usuario}</span>
            <span>{h.fecha}</span>
            {h.estatus && <Estatus texto={h.estatus} />}
          </div>
          <p className="whitespace-pre-line leading-snug">{h.comentario}</p>
        </li>
      ))}
    </ol>
  );
}

const Nota = ({ children }) => <p className="text-ink-muted">{children}</p>;

function ContenidoEtapa({ etapa, datos, pendiente }) {
  const sinLector = <Nota>Esta sección todavía no se puede leer desde Marga; revísala en la intranet.</Nota>;
  if (datos?.error) return <p className="text-state-danger">No se pudo leer esta página de Dinamo: {datos.error}</p>;

  if (etapa === 'BNC') {
    // Dinamo manda la fecha partida en tres renglones; aquí se lee como el resto.
    const comentarios = comentariosBNC(datos?.comentarios).reverse();
    if (comentarios.length) return <Historial items={comentarios.map((c) => ({ usuario: 'Analista de buró', fecha: formatoFecha(c.fecha), comentario: c.texto }))} />;
    return datos?.comentarios ? (
      <pre className="whitespace-pre-wrap font-sans leading-snug">{datos.comentarios}</pre>
    ) : (
      <Nota>Los analistas aún no dejan comentarios de buró.</Nota>
    );
  }

  if (etapa === 'EC') {
    if (!datos?.historial) return sinLector;
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-ink-muted">Estatus de la evaluación</span>
          <Estatus texto={datos.estatus} />
        </div>
        {datos.historial.length ? <Historial items={datos.historial} /> : <Nota>Sin comentarios de evaluación todavía.</Nota>}
      </div>
    );
  }

  if (etapa === 'CC') {
    if (!datos?.bloques) return sinLector;
    return (
      <ul className="space-y-2">
        {datos.bloques.map((b, i) => (
          <li key={i} className="rounded-lg bg-white/5 p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{oracion(b.titulo)}</span>
              <Estatus texto={b.estatus} />
            </div>
            {b.comentarios && <pre className="mt-1 whitespace-pre-wrap font-sans leading-snug text-ink-muted">{b.comentarios}</pre>}
          </li>
        ))}
      </ul>
    );
  }

  if (etapa === 'VF') {
    if (!datos?.visitas) return sinLector;
    if (!datos.visitas.length) return <Nota>Todavía no hay visitas asignadas.</Nota>;
    return (
      <ul className="space-y-2">
        {datos.visitas.map((v, i) => (
          <li key={v.pk ?? i} className="space-y-1.5 rounded-lg bg-white/5 p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{oracion(v.titulo)}</span>
              <Estatus texto={v.estatus} />
            </div>
            {v.pregunta && v.respuesta && (
              <Nota>
                {oracion(v.pregunta)} {oracion(v.respuesta)}
              </Nota>
            )}
            {!v.historial ? (
              <Nota>{pendiente ? 'Trayendo comentarios…' : 'No se pudieron traer los comentarios.'}</Nota>
            ) : v.historial.length ? (
              <Historial items={v.historial} />
            ) : (
              <Nota>Sin comentarios del verificador.</Nota>
            )}
          </li>
        ))}
      </ul>
    );
  }
  return sinLector;
}

