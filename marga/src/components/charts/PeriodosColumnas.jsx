import { diferencia } from '../../lib/panel.js';

/**
 * Una medida: su número del periodo elegido y, al lado, el mismo número en los
 * periodos anteriores. El elegido va a color; los demás son contexto. Cada
 * columna trae su cifra y, al tocarla, el Panel pasa a ese periodo.
 * `periodos` = [{ clave, etiqueta, nombre, actual, enCurso, valor }].
 */
export default function PeriodosColumnas({ titulo, icon: Icon, color, periodos, total, nota, onElegir }) {
  const max = Math.max(1, ...periodos.map((p) => p.valor));
  const i = periodos.findIndex((p) => p.actual);
  const uno = periodos.filter((p) => p.actual).length === 1;
  const previo = uno && i > 0 ? periodos[i - 1] : null;
  return (
    <figure className="m-0 flex h-full flex-col">
      <figcaption>
        <span className="flex items-center gap-2 text-xs text-ink-muted"><Icon size={14} style={{ color }} />{titulo}</span>
        <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span className="font-head text-dato font-extrabold leading-tight tabular-nums text-ink">{total}</span>
          <span className="text-2xs text-ink-muted">{previo ? diferencia(periodos[i], previo) : nota}</span>
        </span>
      </figcaption>
      <div className="mt-3 flex flex-1 items-end gap-1">
        {periodos.map((p) => (
          <button
            key={p.clave}
            type="button"
            onClick={() => onElegir(p)}
            aria-pressed={p.actual}
            aria-label={`${p.nombre}: ${p.valor} ${titulo.toLowerCase()}`}
            title={`${p.nombre}: ${p.valor}${p.enCurso ? ' (en curso)' : ''}`}
            className="group flex min-w-0 flex-1 flex-col items-center rounded-lg pb-1 pt-1 transition hover:bg-white/5"
          >
            <span className={`text-2xs tabular-nums ${p.actual ? 'font-bold text-ink' : 'text-ink-muted'}`}>{p.valor}</span>
            <span className="mt-1 flex h-14 w-full items-end justify-center border-b border-white/15">
              <span
                className={`block w-full max-w-[24px] rounded-t transition-opacity ${p.actual ? '' : 'opacity-45 group-hover:opacity-80'}`}
                style={{ height: p.valor ? `${Math.max(5, (p.valor / max) * 100)}%` : 0, backgroundColor: color }}
              />
            </span>
            <span className={`mt-1 text-center text-2xs leading-tight ${p.actual ? 'font-semibold text-ink' : 'text-ink-faint'}`}>{p.etiqueta}</span>
          </button>
        ))}
      </div>
    </figure>
  );
}
