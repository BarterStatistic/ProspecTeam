import { Search, Plus } from 'lucide-react';
import { VIEW_META } from '../../lib/constants.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useUI } from '../../context/UIContext.jsx';
import { canAddClient, canUsarBartersito } from '../../lib/permissions.js';
import Button from '../ui/Button.jsx';
import NotificationBell from './NotificationBell.jsx';
import { MargaMini } from '../bartersito/MargaOrbe.jsx';

export default function TopBar({ section, onOpenSearch }) {
  const { role } = useAuth();
  const { openAddClient, openBartersito } = useUI();
  const meta = VIEW_META[section] ?? { label: 'Mi día', type: 'midia' };
  const showAdd = meta.type === 'board' && canAddClient(role, section);

  return (
    <header className="z-30 flex shrink-0 items-center gap-2 border-b border-white/[0.08] bg-navy-900 px-4 py-2.5 sm:px-5 md:gap-2.5 md:py-3">
      <h2 className="min-w-[7.5rem] flex-1 truncate font-head text-lg font-extrabold text-ink md:text-xl">
        {meta.label}
      </h2>

      {/* Computadora: campo de búsqueda con su atajo. Celular: solo el ícono. */}
      <button
        onClick={onOpenSearch}
        aria-label="Buscar clientes"
        className="flex h-10 items-center justify-center gap-2 rounded-[10px] px-2.5 tactil:min-w-[44px] text-sm text-ink-faint transition hover:text-ink-muted tactil:h-11 md:min-w-0 md:border lg:min-w-[240px] md:border-white/[0.08] md:bg-navy-800 md:px-3"
      >
        <Search size={18} className="md:h-4 md:w-4" />
        <span className="hidden whitespace-nowrap md:inline lg:hidden">Buscar</span>
        <span className="hidden whitespace-nowrap lg:inline">Buscar cliente o teléfono</span>
        <kbd className="m-kbd ml-auto hidden lg:inline">/</kbd>
      </button>

      {/* Bartersito: solo administrador (canUsarBartersito). En celular está en "Más". */}
      {canUsarBartersito(role) && (
        <button
          onClick={openBartersito}
          aria-label="Hablar con Marga"
          title="Hablar con Marga (tecla B)"
          className="hidden h-10 w-10 place-items-center tactil:h-11 tactil:w-11 rounded-[10px] text-ink-muted transition hover:bg-navy-700 hover:text-ink md:grid"
        >
          <MargaMini size={22} />
        </button>
      )}

      <NotificationBell />

      {showAdd && (
        <Button variant="gold" size="md" aria-label="Agregar cliente" onClick={() => openAddClient(section)} className="hidden whitespace-nowrap md:inline-flex">
          <Plus size={18} />
          <span className="lg:hidden">Agregar</span>
          <span className="hidden lg:inline">Agregar cliente</span>
        </Button>
      )}
    </header>
  );
}
