import { useState } from 'react';
import { Download, ExternalLink, FileText, ListChecks, Maximize2, X } from 'lucide-react';
import Button from '../ui/Button.jsx';
import { saveBlob } from '../../lib/saveFile.js';
import { tablaACsv } from '../../lib/bartersito.js';
import { decidir } from '../../lib/agencia.js';
import { store, storeMode } from '../../lib/store/index.js';

// Bloques visuales que Bartersito manda junto con su texto (ver normalizarBloque en
// supabase/functions/_shared/bartersitoLogic.js). Todo llega ya limpio: URLs https y tamaños con tope.

const Titulo = ({ children }) =>
  children ? <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-faint">{children}</p> : null;

export function Grafica({ titulo, filas }) {
  const max = Math.max(1, ...filas.map((f) => f.value));
  return (
    <figure className="mt-2 min-w-[240px]">
      <Titulo>{titulo}</Titulo>
      <ul className="space-y-1.5">
        {filas.map((f) => (
          <li key={f.label} className="flex items-center gap-2 text-xs">
            <span className="w-28 shrink-0 truncate text-ink-muted" title={f.label}>{f.label}</span>
            <span className="h-3 min-w-0 flex-1 overflow-hidden rounded bg-navy-800">
              <span className="block h-full rounded bg-sky2" style={{ width: `${(Math.max(0, f.value) / max) * 100}%` }} />
            </span>
            <span className="w-10 shrink-0 text-right font-semibold tabular-nums text-ink">{f.value.toLocaleString('es-MX')}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function Tabla({ titulo, columnas, filas }) {
  const [todas, setTodas] = useState(false);
  const visibles = todas ? filas : filas.slice(0, 8);
  const numerica = columnas.map((_, i) => filas.every((f) => typeof f[i] === 'number' || /^[$\d.,%\s-]+$/.test(String(f[i] ?? ''))));
  const descargar = () =>
    saveBlob(new Blob([tablaACsv({ columnas, filas })], { type: 'text/csv;charset=utf-8' }), `${(titulo || 'tabla-bartersito').replace(/[^\w\- áéíóúñ]/gi, '').trim() || 'tabla'}.csv`);
  return (
    <div className="mt-2 min-w-0">
      <div className="flex items-end justify-between gap-2">
        <Titulo>{titulo}</Titulo>
        <button onClick={descargar} className="mb-1 inline-flex items-center gap-1 text-[11px] text-sky2-light hover:underline" title="Descargar como CSV (Excel)">
          <Download size={12} /> CSV
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-white/[0.08]">
        <table className="w-full border-collapse text-[12.5px]">
          <thead className="bg-navy-900/70">
            <tr>
              {columnas.map((c, i) => (
                <th key={c} className={`whitespace-nowrap px-2.5 py-1.5 font-semibold text-ink-muted ${numerica[i] ? 'text-right' : 'text-left'}`}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.map((f, r) => (
              <tr key={r} className="border-t border-white/[0.06]">
                {f.map((v, i) => (
                  <td key={i} className={`px-2.5 py-1.5 text-ink ${numerica[i] ? 'text-right tabular-nums' : ''}`}>
                    {typeof v === 'number' ? v.toLocaleString('es-MX') : v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filas.length > 8 && (
        <button onClick={() => setTodas((v) => !v)} className="mt-1 text-[11.5px] text-sky2-light hover:underline">
          {todas ? 'Ver menos' : `Ver las ${filas.length} filas`}
        </button>
      )}
    </div>
  );
}

function Kpis({ titulo, items }) {
  return (
    <div className="mt-2">
      <Titulo>{titulo}</Titulo>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-[repeat(auto-fit,minmax(120px,1fr))]">
        {items.map((k) => (
          <div key={k.label} className="rounded-lg border border-white/[0.08] bg-navy-900/60 px-2.5 py-2">
            <p className="truncate text-[11px] text-ink-faint">{k.label}</p>
            <p className="text-lg font-semibold tabular-nums text-ink">{k.valor}</p>
            {k.nota && <p className="truncate text-[11px] text-ink-muted" title={k.nota}>{k.nota}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Imagen({ url, abrir, pie, onAmpliar }) {
  const [fallo, setFallo] = useState(false);
  if (fallo) {
    return (
      <a href={abrir} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm text-sky2-light hover:underline">
        <ExternalLink size={13} /> {pie || 'Abrir imagen'}
      </a>
    );
  }
  return (
    <figure className="mt-2">
      <button onClick={() => onAmpliar?.({ url, abrir, pie })} className="group relative block overflow-hidden rounded-lg border border-white/[0.08]" aria-label={`Ampliar ${pie || 'imagen'}`}>
        <img src={url} alt={pie || 'Imagen de Bartersito'} loading="lazy" referrerPolicy="no-referrer" onError={() => setFallo(true)} className="max-h-72 w-auto max-w-full object-contain" />
        <span className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-md bg-navy-900/80 text-ink opacity-0 transition group-hover:opacity-100">
          <Maximize2 size={14} />
        </span>
      </button>
      {pie && <figcaption className="mt-1 text-[11.5px] text-ink-muted">{pie}</figcaption>}
    </figure>
  );
}

function Resumen({ titulo, texto, puntos }) {
  return (
    <div className="mt-2 rounded-lg border-l-2 border-gold bg-navy-900/50 px-3 py-2">
      <p className="mb-1 flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
        <ListChecks size={14} className="text-gold" /> {titulo}
      </p>
      {texto && <p className="whitespace-pre-line text-[13px] text-ink-muted">{texto}</p>}
      {puntos.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-4 text-[13px] text-ink-muted marker:text-gold">
          {puntos.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
    </div>
  );
}

function Entregable({ titulo, url, formato, descripcion }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className="mt-2 flex items-center gap-2.5 rounded-lg border border-white/[0.08] bg-navy-900/60 px-3 py-2 transition hover:border-sky2/50">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-navy-700 text-sky2">
        <FileText size={17} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold text-ink">{titulo}</span>
        <span className="block truncate text-[11.5px] text-ink-muted">{[formato, descripcion].filter(Boolean).join(' · ') || 'Abrir'}</span>
      </span>
      <ExternalLink size={14} className="shrink-0 text-ink-faint" />
    </a>
  );
}

// Botones de cada tipo de decisión (los mismos que en «Por decidir hoy»; las que piden texto o
// fecha siguen allá). La idea se descarta con motivo «otro».
const BOTONES = {
  accion: [['aprobar', '✅ Hacerlo', 'gold'], ['rechazar', '❌ No', 'outline']],
  propuesta: [['aprobar', '✅ Aprobar', 'gold'], ['rechazar', '❌ Rechazar', 'outline']],
  idea: [['autorizar', '✅ Autorizar', 'gold'], ['descartar', '❌ Descartar', 'outline']],
  pieza: [['publicar', '📣 Publicar ahora', 'gold']],
};
const QUE = { accion: 'Acción en Marga', propuesta: 'Propuesta de Meta Ads', idea: 'Idea del Creativo', pieza: 'Pieza lista' };
const AVISO = {
  'accion:aprobar': 'Se hace en Marga ahora mismo, una sola vez.',
  'propuesta:aprobar': 'Se aplica en Meta Ads.',
  'pieza:publicar': 'Se publica de inmediato en la página de Dinamo.',
};

/** Una decisión pendiente con sus botones, dentro de la plática. Confirma antes de mandar. */
export function Decision({ que, id, titulo, detalle, onDecidida }) {
  const [pidiendo, setPidiendo] = useState(null);
  const [estado, setEstado] = useState(null); // { ok, texto }
  const [mandando, setMandando] = useState(false);

  async function confirmar() {
    setMandando(true);
    const pedido = { tipo: que, id, accion: pidiendo };
    if (que === 'idea' && pidiendo === 'descartar') pedido.motivo = 'otro';
    const r = await decidir(storeMode, store, pedido);
    setMandando(false);
    setPidiendo(null);
    const texto = r.ok
      ? r.yaDecidida
        ? r.mensaje || 'Ya estaba decidida.'
        : r.mensaje || (pedido.accion === 'rechazar' || pedido.accion === 'descartar' ? 'Listo, no se hace.' : 'Listo, hecho.')
      : r.error || 'No se pudo.';
    setEstado({ ok: r.ok, texto });
    onDecidida?.({ ...pedido, ok: r.ok, texto, titulo });
  }

  const etiqueta = pidiendo && BOTONES[que].find(([a]) => a === pidiendo);
  return (
    <div className="mt-2 rounded-lg border border-gold/40 bg-navy-900/60 px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gold">{QUE[que]} #{id}</p>
      {titulo && <p className="mt-0.5 text-[13.5px] font-semibold text-ink">{titulo}</p>}
      {detalle && <p className="text-[12.5px] text-ink-muted">{detalle}</p>}
      {estado ? (
        <p className={`mt-2 text-[12.5px] font-medium ${estado.ok ? 'text-state-success' : 'text-state-danger'}`}>{estado.texto}</p>
      ) : pidiendo ? (
        <div className="mt-2">
          <p className="text-[12.5px] text-ink">¿Seguro? {AVISO[`${que}:${pidiendo}`] ?? ''}</p>
          <div className="mt-1.5 flex gap-1.5">
            <Button size="sm" variant={etiqueta[2] === 'gold' ? 'gold' : 'danger'} disabled={mandando} onClick={confirmar}>
              {mandando ? 'Mandando…' : 'Sí'}
            </Button>
            <Button size="sm" variant="ghost" disabled={mandando} onClick={() => setPidiendo(null)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {BOTONES[que].map(([accion, texto, variante]) => (
            <Button key={accion} size="sm" variant={variante} onClick={() => setPidiendo(accion)}>{texto}</Button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Imagen a pantalla completa. */
export function Visor({ imagen, onClose }) {
  if (!imagen) return null;
  return (
    <div role="dialog" aria-label="Imagen ampliada" className="fixed inset-0 z-[60] grid place-items-center bg-black/85 p-4" onClick={onClose}>
      <button onClick={onClose} aria-label="Cerrar" className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-lg bg-navy-800 text-ink">
        <X size={19} />
      </button>
      <figure className="max-h-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
        <img src={imagen.url.replace(/sz=w\d+/, 'sz=w2000')} alt={imagen.pie || 'Imagen'} referrerPolicy="no-referrer" className="max-h-[80vh] w-auto rounded-lg object-contain" />
        <figcaption className="mt-2 flex items-center justify-between gap-3 text-sm text-ink-muted">
          <span>{imagen.pie}</span>
          <a href={imagen.abrir} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-sky2-light hover:underline">
            <ExternalLink size={13} /> Abrir original
          </a>
        </figcaption>
      </figure>
    </div>
  );
}

/**
 * Todos los bloques de un mensaje. Las sugerencias no se dibujan aquí: el chat las muestra como
 * botones debajo del último mensaje (`onSugerencia`).
 */
export default function Bloques({ bloques, onAmpliar, onDecidida }) {
  if (!bloques?.length) return null;
  return bloques.map((b, i) => {
    const k = `${b.tipo}-${i}`;
    if (b.tipo === 'tabla') return <Tabla key={k} {...b} />;
    if (b.tipo === 'kpis') return <Kpis key={k} {...b} />;
    if (b.tipo === 'grafica') return <Grafica key={k} {...b} />;
    if (b.tipo === 'imagen') return <Imagen key={k} {...b} onAmpliar={onAmpliar} />;
    if (b.tipo === 'resumen') return <Resumen key={k} {...b} />;
    if (b.tipo === 'entregable') return <Entregable key={k} {...b} />;
    if (b.tipo === 'decision') return <Decision key={k} {...b} onDecidida={onDecidida} />;
    return null;
  });
}
