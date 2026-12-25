import { useState } from 'react';

/**
 * Una medida con su propia escala: total a la izquierda y barras por periodo.
 * Se apilan varias (Registrados, Ventas, Cancelados) en vez de una sola
 * gráfica de tres líneas, donde las ventas (pocas) quedaban aplastadas contra
 * los registros (muchos).
 *
 * `points` = [{ label, value }]. Al pasar el cursor o tocar una barra se
 * muestra su dato; `formato` da forma al número (p. ej. dinero).
 */
export default function MiniBars({
  label,
  color,
  points,
  total,
  unidad = 'periodo',
  formato = (v) => v,
  alto = 62,
}) {
  const [sel, setSel] = useState(null);
  const max = Math.max(1, ...points.map((p) => p.value));
  const activo = sel != null ? points[sel] : null;
  // Toda la gráfica responde al dedo: cada barra sola era demasiado angosta.
  const senalar = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    setSel(Math.min(points.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * points.length))));
  };

  return (
    <div className="grid gap-1.5 md:grid-cols-[118px_1fr] md:items-end md:gap-3">
      <div className="flex items-baseline gap-2 md:block">
        <p className="flex items-center gap-1.5 text-xs text-ink-muted">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: color }} />
          {label}
        </p>
        <p className="font-head text-dato font-extrabold tabular-nums leading-tight text-ink">
          {formato(total)}
        </p>
        <p className="ml-auto text-2xs text-ink-faint md:ml-0" aria-live="polite">
          {activo
            ? `${activo.label}: ${formato(activo.value)}`
            : `máx. ${formato(max)} por ${unidad}`}
        </p>
      </div>
      <div
        className="flex cursor-crosshair touch-pan-y items-end gap-0.5 border-b border-white/[0.08]"
        style={{ height: alto }}
        role="slider"
        tabIndex={0}
        aria-label={`${label} por ${unidad}. Usa las flechas para recorrer.`}
        aria-valuemin={0}
        aria-valuemax={points.length - 1}
        aria-valuenow={sel ?? points.length - 1}
        aria-valuetext={activo ? `${activo.label}: ${formato(activo.value)}` : undefined}
        onPointerMove={(e) => senalar(e)}
        onPointerDown={(e) => senalar(e)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setSel(null)}
        onKeyDown={(e) => {
          const paso = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (!paso) return;
          e.preventDefault();
          setSel((v) => Math.min(points.length - 1, Math.max(0, (v ?? points.length) + paso)));
        }}
      >
        {points.map((p, i) => (
          <span
            key={i}
            className={`block min-w-[2px] flex-1 rounded-t-[3px] ${sel == null || sel === i ? '' : 'opacity-50'}`}
            style={{ height: p.value ? `${Math.max((p.value / max) * 100, 6)}%` : '2%', backgroundColor: p.value ? color : 'rgba(148,170,210,0.18)' }}
          />
        ))}
      </div>
    </div>
  );
}
