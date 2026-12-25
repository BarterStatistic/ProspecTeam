import { useEffect, useState } from 'react';
import { ChevronRight, Gavel } from 'lucide-react';
import { store, storeMode } from '../../lib/store/index.js';
import { cargarResumen } from '../../lib/resumenDia.js';
import { useUI } from '../../context/UIContext.jsx';
import Card from '../ui/Card.jsx';

/**
 * Lo pendiente se decide en un solo lugar (Mi día › Decisiones). Donde antes se
 * repetía la lista completa queda este renglón con cuántas hay y el camino.
 */
export default function EnlaceDecisiones({ de }) {
  const { goToSection } = useUI();
  const [n, setN] = useState(null);
  useEffect(() => {
    let vivo = true;
    cargarResumen(storeMode, store).then((r) => vivo && setN(r?.datos?.decisiones?.[de] ?? null)).catch(() => {});
    return () => { vivo = false; };
  }, [de]);
  const quien = de === 'agencia' ? 'de la agencia' : 'del Supervisor de Alex';
  return (
    <Card>
      <button onClick={() => goToSection('midia', { pestana: 'decisiones' })} className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-ink">
        <Gavel size={18} className="shrink-0 text-gold" />
        <span className="min-w-0 flex-1">
          <b>{n ?? '—'} por decidir</b> <span className="text-ink-muted">{quien}</span>
        </span>
        <span className="flex shrink-0 items-center gap-0.5 text-xs font-semibold text-sky2-light">Decidir en Mi día <ChevronRight size={15} /></span>
      </button>
    </Card>
  );
}
