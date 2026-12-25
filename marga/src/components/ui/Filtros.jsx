import { useState } from 'react';
import { CalendarRange, X } from 'lucide-react';
import { formatDateShort, fromDateInput } from '../../lib/format.js';
import Input from './Input.jsx';

// Una sola pieza de filtro para toda la app: tableros, Panel, Comisiones, Citas
// y Ventas usan la misma, con un solo tamaño y color.

export function Ficha({ activa = false, color, tono = 'oro', className = '', children, ...props }) {
  const TONO = { oro: 'bg-gold/20 text-gold', mal: 'bg-state-danger/15 text-state-danger ring-1 ring-state-danger/40' };
  return (
    <button
      type="button"
      aria-pressed={activa}
      className={`inline-flex min-h-[32px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition tactil:min-h-[44px] tactil:min-w-[44px] justify-center tactil:px-3.5
        ${activa ? (color ? 'text-ink' : TONO[tono]) : 'bg-white/[0.06] text-ink-muted hover:bg-white/10 hover:text-ink'} ${className}`}
      style={activa && color ? { backgroundColor: `${color}40` } : undefined}
      {...props}
    >
      {color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />}
      {children}
    </button>
  );
}

/** Renglón de fichas con su nombre: «Vendedor  Todos · Alejandro · Emmanuel». */
export function GrupoFichas({ etiqueta, fija = false, className = '', children }) {
  return (
    <div role="group" aria-label={etiqueta} className={`${fija ? '' : 'm-fila '}flex flex-wrap items-center gap-1.5 ${className}`}>
      {etiqueta && <span className="mr-0.5 text-xs text-ink-faint">{etiqueta}</span>}
      {children}
    </div>
  );
}

/**
 * Rango de fechas plegado en una ficha: «Fechas…» abre Desde/Hasta y, con un
 * rango puesto, la ficha lo muestra. `useRango` guarda si está abierto.
 */
export function FichaFechas({ desde, hasta, abierta, onAbrir, onLimpiar }) {
  const activa = !!(desde || hasta);
  const corto = (v) => formatDateShort(fromDateInput(v));
  return (
    <span className="inline-flex items-center gap-1">
      <Ficha activa={activa || abierta} onClick={onAbrir} aria-expanded={abierta}>
        <CalendarRange size={14} />
        {activa ? `${desde ? corto(desde) : 'Inicio'} – ${hasta ? corto(hasta) : 'hoy'}` : 'Fechas…'}
      </Ficha>
      {activa && (
        <button type="button" onClick={onLimpiar} aria-label="Quitar el rango de fechas" className="m-toque grid h-8 w-8 place-items-center rounded-full text-ink-muted hover:bg-white/10 hover:text-ink">
          <X size={15} />
        </button>
      )}
    </span>
  );
}

export function CamposFechas({ desde, hasta, onDesde, onHasta, etiquetas = ['Desde', 'Hasta'] }) {
  return (
    <div className="mt-3 flex flex-wrap gap-3 border-t border-white/[0.08] pt-3">
      <Input label={etiquetas[0]} type="date" value={desde} onChange={(e) => onDesde(e.target.value)} className="min-w-0 flex-1 sm:w-44 sm:flex-none" />
      <Input label={etiquetas[1]} type="date" value={hasta} onChange={(e) => onHasta(e.target.value)} className="min-w-0 flex-1 sm:w-44 sm:flex-none" />
    </div>
  );
}

export const useAbierto = (inicial = false) => {
  const [abierto, setAbierto] = useState(inicial);
  return [abierto, () => setAbierto((v) => !v), setAbierto];
};
