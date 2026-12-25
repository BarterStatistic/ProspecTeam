/**
 * Embudo en barras alineadas: cada paso con su cifra, cuántos siguen de cada
 * 100 y una marca con el periodo anterior. Solo donde hay volumen suficiente
 * para que «de cada 100» diga algo (conversaciones de Alex).
 */
export default function EmbudoPasos({ pasos, previo = 'semana anterior' }) {
  const max = Math.max(1, ...pasos.flatMap((p) => [p.valor, p.previo ?? 0]));
  const x = (v) => `${(v / max) * 100}%`;
  return (
    <div>
      <ol className="space-y-3">
        {pasos.map((p, i) => {
          const antes = pasos[i - 1]?.valor;
          return (
            <li key={p.label} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[170px_1fr_170px]">
              <span className="text-xs text-ink">{p.label}</span>
              <span className="relative col-span-2 row-start-2 block h-5 sm:col-span-1 sm:row-start-auto">
                <span className="absolute inset-y-0 left-0 min-w-[3px] rounded-r bg-sky2" style={{ width: x(p.valor) }} />
                {p.previo != null && <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: x(p.previo) }} title={`${previo}: ${p.previo}`} />}
              </span>
              <span className="text-right text-2xs text-ink-muted sm:text-left">
                <b className="mr-1.5 font-head text-lg font-bold tabular-nums text-ink">{p.valor}</b>
                {antes ? `${Math.round((p.valor / antes) * 100)} de cada 100` : ''}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 flex items-center gap-2 text-2xs text-ink-muted"><span className="h-3.5 w-0.5 bg-ink" />Dónde iba la {previo}. «De cada 100» compara con el paso de arriba.</p>
    </div>
  );
}
