import { MarcaEtapa } from '../dinamo/EtapasDinamo.jsx';
import { ESTADO_ETAPA_NOMBRE, ETAPA_NOMBRE } from '../../lib/dinamo.js';

/** Las 7 etapas de Dinamo con un cuadro por crédito: dónde rechaza y dónde pide corregir. */
export default function CreditosPorEtapa({ filas }) {
  return (
    <div>
      <ul className="space-y-2">
        {filas.map((f) => {
          const dicho = [f.rechazados && `${f.rechazados} ${f.rechazados === 1 ? 'rechazado' : 'rechazados'}`, f.corregir && `${f.corregir} por corregir`].filter(Boolean).join(', ');
          return (
            <li key={f.etapa} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-xs sm:grid-cols-[150px_auto_1fr]">
              <span className="text-ink">{ETAPA_NOMBRE[f.etapa]}</span>
              <span className="col-span-2 row-start-2 flex flex-wrap gap-0.5 sm:col-span-1 sm:row-start-auto">
                {f.celdas.map((c) => (
                  <span key={c.folio} title={`${c.cliente} (folio ${c.folio}): ${ESTADO_ETAPA_NOMBRE[c.estado]}`}>
                    <MarcaEtapa estado={c.estado} className="h-5 w-5 rounded-[5px]" />
                  </span>
                ))}
              </span>
              <span className={`text-right text-2xs sm:text-left ${dicho ? 'font-semibold text-ink' : 'text-ink-faint'}`}>{dicho || 'Sin pendientes'}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-2xs text-ink-muted">
        {['rechazado', 'correccion', 'proceso', 'ok'].map((e) => (
          <span key={e} className="flex items-center gap-1.5"><MarcaEtapa estado={e} className="h-4 w-4 rounded" />{ESTADO_ETAPA_NOMBRE[e]}</span>
        ))}
      </p>
    </div>
  );
}
