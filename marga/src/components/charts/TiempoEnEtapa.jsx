import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { fullName } from '../../lib/clients.js';
import { DIAS_TOPE } from '../../lib/panel.js';

const ALTO_MAX = 6; // puntos apilados por día antes de resumir con «+n»
const pos = (dias, tope) => `${((Math.min(dias, tope) + 0.5) / (tope + 1)) * 100}%`;
const MARCAS = { 30: [[7, '7 días'], [14, '14'], [21, '21']], 14: [[2, '2 días'], [7, '7']] };
const enDias = (n) => (n === 0 ? 'hoy' : n === 1 ? '1 día' : `${n} días`);

/** Un punto por cliente, colocado según los días que lleva en la etapa. */
function Pista({ fila, tope, onSenalar }) {
  const pilas = new Map();
  for (const c of fila.clientes) {
    const d = Math.min(c.dias, tope);
    pilas.set(d, [...(pilas.get(d) ?? []), c]);
  }
  const alto = Math.min(ALTO_MAX, Math.max(1, ...[...pilas.values()].map((p) => p.length)));
  return (
    <span className="relative block w-full border-b border-white/15" style={{ height: alto * 10 + 8 }} onMouseLeave={() => onSenalar(null)}>
      {fila.limite != null && (
        <span className="absolute -bottom-px top-0 border-l border-dashed border-ink-faint/70" style={{ left: `${(fila.limite / (tope + 1)) * 100}%` }} />
      )}
      {[...pilas].flatMap(([d, lista]) => {
        const caben = lista.length > ALTO_MAX ? lista.slice(0, ALTO_MAX - 1) : lista;
        return [
          ...caben.map((c, k) => (
            <span
              key={c.client.id}
              onMouseEnter={() => onSenalar({ fila: fila.id, dias: d, texto: `${fullName(c.client) || 'Sin nombre'}, ${enDias(c.dias)}`, detalle: c.client.createdBy })}
              className={`absolute h-2 w-2 -translate-x-1/2 rounded-full ${c.pasado ? 'bg-state-warning' : 'bg-sky2'}`}
              style={{ left: pos(d, tope), bottom: 3 + k * 10 }}
            />
          )),
          lista.length > caben.length && (
            <span key={`mas${d}`} className="absolute -translate-x-1/2 text-[12px] leading-none text-ink-muted" style={{ left: pos(d, tope), bottom: 3 + caben.length * 10 }}>
              +{lista.length - caben.length}
            </span>
          ),
        ];
      })}
    </span>
  );
}

/**
 * Cuánto lleva cada cliente en su etapa. Reemplaza la barra que solo contaba:
 * el conteo sigue a la derecha, y la posición dice quién está detenido. Tocar
 * una etapa abre su lista, que también sirve de tabla.
 */
export default function TiempoEnEtapa({ filas, titulo, onAbrir }) {
  const [abierta, setAbierta] = useState(null);
  const [senal, setSenal] = useState(null);
  const tope = DIAS_TOPE[filas[0].section];
  return (
    <div>
      <p className="mb-1 text-xs font-semibold text-ink-muted">{titulo}</p>
      <ul>
        {filas.map((f) => {
          const activa = abierta === f.id;
          return (
            <li key={f.id} className="relative">
              <button
                type="button"
                onClick={() => setAbierta(activa ? null : f.id)}
                disabled={!f.clientes.length}
                aria-expanded={activa}
                className="grid w-full grid-cols-[1fr_auto] items-end gap-x-3 rounded-lg px-1 py-1.5 text-left transition enabled:hover:bg-white/[0.04] tactil:min-h-[44px] sm:grid-cols-[168px_1fr_104px]"
              >
                <span className="text-xs leading-4 text-ink">{f.label}</span>
                <span className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto"><Pista fila={f} tope={tope} onSenalar={setSenal} /></span>
                <span className="flex items-end justify-end gap-1.5 text-right text-2xs text-ink-muted">
                  <span>
                    <b className="text-xs tabular-nums text-ink">{f.clientes.length}</b>
                    {f.pasados > 0 && <span className="sm:block"><span className="sm:hidden">, </span>{f.pasados} {f.pasados === 1 ? 'detenido' : 'detenidos'}</span>}
                  </span>
                  <ChevronDown size={15} className={`shrink-0 text-ink-faint transition ${activa ? 'rotate-180' : ''} ${f.clientes.length ? '' : 'invisible'}`} />
                </span>
              </button>
              {senal?.fila === f.id && (
                <span
                  className="pointer-events-none absolute bottom-full z-20 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-white/15 bg-navy-600 px-2.5 py-1.5 text-xs font-semibold text-ink shadow-card sm:block"
                  style={{ left: `calc(184px + (100% - 304px) * ${(senal.dias + 0.5) / (tope + 1)})` }}
                >
                  {senal.texto}
                  <span className="block text-2xs font-normal text-ink-muted">{senal.detalle}</span>
                </span>
              )}
              {activa && (
                <ul className="mb-2 ml-1 max-h-64 overflow-y-auto rounded-lg bg-navy-900/50 px-3 py-1">
                  {f.clientes.map((c) => (
                    <li key={c.client.id} className="border-b border-white/[0.06] last:border-0">
                      <button type="button" onClick={() => onAbrir(c.client)} className="flex w-full items-center gap-2 py-1.5 text-left text-xs tactil:min-h-[44px] hover:underline">
                        <span className="min-w-0 flex-1 truncate font-medium text-ink">{fullName(c.client) || 'Sin nombre'}</span>
                        <span className="truncate text-ink-muted">{c.client.createdBy}</span>
                        <span className={`w-14 shrink-0 text-right tabular-nums ${c.pasado ? 'font-semibold text-state-warning' : 'text-ink-muted'}`}>{enDias(c.dias)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      <div className="grid px-1 sm:grid-cols-[168px_1fr_104px] sm:gap-x-3" aria-hidden="true">
        <span className="relative block h-4 text-2xs text-ink-faint sm:col-start-2">
          {[[0, 'hoy'], ...MARCAS[tope], [tope, `${tope} o más`]].map(([d, t]) => (
            <span key={d} className={`absolute whitespace-nowrap ${d === tope ? 'right-0' : d === 0 ? 'left-0' : '-translate-x-1/2'}`} style={d && d !== tope ? { left: pos(d, tope) } : undefined}>{t}</span>
          ))}
        </span>
      </div>
    </div>
  );
}
