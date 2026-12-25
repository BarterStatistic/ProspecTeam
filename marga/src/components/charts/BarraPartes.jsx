/** Un total repartido en partes. `partes` = [{ id, label, valor, clase, icon }]; las cifras van en la lista. */
export default function BarraPartes({ partes, etiqueta }) {
  const con = partes.filter((p) => p.valor > 0);
  return (
    <div>
      <div className="flex h-4 gap-0.5" role="img" aria-label={`${etiqueta}: ${partes.map((p) => `${p.label} ${p.valor}`).join(', ')}`}>
        {con.map((p) => (
          <span key={p.id} title={`${p.label}: ${p.valor}`} className={`min-w-[6px] first:rounded-l last:rounded-r ${p.clase}`} style={{ flexGrow: p.valor, flexBasis: 0 }} />
        ))}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {partes.map((p) => (
          <li key={p.id} className="flex items-start gap-2 text-xs text-ink-muted">
            <span className={`mt-1 h-3 w-3 shrink-0 rounded-[3px] ${p.clase}`} />
            <span><b className="block font-head text-lg font-bold leading-5 tabular-nums text-ink">{p.valor}</b>{p.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
