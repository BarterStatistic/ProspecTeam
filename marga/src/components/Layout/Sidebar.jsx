import { Keyboard, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useData } from '../../context/DataContext.jsx';
import { ROLE_LABELS, userColor } from '../../lib/constants.js';
import Avatar from '../ui/Avatar.jsx';
import BackupMenu from './BackupMenu.jsx';
import { GRUPOS, destinosDe } from './navegacion.js';
import { useBadges } from './useBadges.js';

function NavButton({ icon: Icon, label, corto = label, badge, destacado, isActive, onClick }) {
  return (
    <button
      onClick={onClick}
      aria-current={isActive ? 'page' : undefined}
      aria-label={label}
      title={label}
      className={`relative flex w-full flex-col items-center gap-0.5 rounded-[10px] px-1 py-1.5 text-2xs transition xl:flex-row xl:gap-2.5 xl:px-2.5 xl:py-2 xl:text-sm tactil:min-h-[48px] tactil:justify-center xl:tactil:min-h-[44px]
        ${isActive ? 'bg-navy-700 font-semibold text-ink' : 'font-medium text-ink-muted hover:bg-navy-700 hover:text-ink'}`}
    >
      {isActive && <span className="absolute -left-2 bottom-2 top-2 w-[3px] rounded-r bg-gold xl:-left-3" aria-hidden="true" />}
      <Icon size={19} className={`shrink-0 ${isActive ? 'text-gold' : ''}`} />
      <span className="truncate xl:hidden">{corto}</span>
      <span className="hidden flex-1 truncate text-left xl:block">{label}</span>
      {badge !== undefined &&
        (destacado ? (
          <span className="absolute right-2 top-0.5 min-w-[18px] rounded-full bg-gold px-1 text-center text-2xs font-bold tabular-nums text-sobre xl:static xl:px-1.5">{badge}</span>
        ) : (
          <span className="hidden text-2xs font-semibold tabular-nums text-ink-faint xl:inline">{badge}</span>
        ))}
    </button>
  );
}

/**
 * Menú lateral, solo en computadora. En celular la navegación vive en la
 * barra inferior y en la hoja "Más" (BottomBar.jsx).
 */
export default function Sidebar({ active, onNavigate, onOpenProfile, onOpenShortcuts }) {
  const { user, role, logout } = useAuth();
  const { myProfile } = useData();
  const { badges, destacado } = useBadges();
  const destinos = destinosDe(role);

  return (
    <aside className="hidden h-full w-[88px] shrink-0 flex-col border-r border-white/[0.08] bg-navy-800 px-2 pb-3 pt-4 md:flex xl:w-[232px] xl:px-3 xl:pt-5">
      {/* Solo el nombre: Marga no lleva logo ni número de versión. */}
      <div className="pb-2 text-center xl:px-2 xl:pb-4 xl:text-left">
        <h1 className="font-head text-xl font-extrabold leading-none xl:text-dato tracking-tight text-ink">
          Marga
        </h1>
        <p className="mt-1 hidden text-2xs text-ink-faint xl:block">Dinamo Saltillo</p>
      </div>

      <nav className="-ml-2 min-h-0 flex-1 overflow-y-auto pl-2 xl:-ml-3 xl:pl-3">
        {GRUPOS.map((grupo) => {
          const items = destinos.filter((d) => d.grupo === grupo.id);
          if (items.length === 0) return null;
          return (
            <div key={grupo.id}>
              <p className="mx-2 mt-2 border-t border-white/[0.08] pt-2 text-xs font-semibold text-ink-faint xl:mx-0 xl:mt-0 xl:border-0 xl:px-2.5 xl:pb-1 xl:pt-3.5">
                <span className="hidden xl:inline">{grupo.label}</span>
              </p>
              <div className="space-y-0.5">
                {items.map((d) => (
                  <NavButton
                    key={d.id}
                    icon={d.icon}
                    label={d.label}
                    corto={d.corto}
                    badge={badges[d.id]}
                    destacado={destacado[d.id]}
                    isActive={active === d.id}
                    onClick={() => onNavigate(d.id)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Respaldo: antes en la barra superior de todas las pantallas. */}
      <div className="mt-2 hidden xl:block">
        <BackupMenu variant="sidebar" />
        <button
          onClick={onOpenShortcuts}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-ink-faint transition tactil:min-h-[44px] hover:bg-navy-700 hover:text-ink-muted"
        >
          <Keyboard size={18} />
          Atajos de teclado
          <kbd className="m-kbd ml-auto">?</kbd>
        </button>
      </div>
      <div className="mt-1 xl:hidden"><BackupMenu variant="riel" /></div>

      <div className="mt-1.5 flex flex-col items-center gap-1 border-t xl:flex-row border-white/[0.08] pt-2.5">
        <button
          onClick={onOpenProfile}
          aria-label={`Abrir mi perfil (${user?.username ?? ''})`}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-2.5 rounded-lg px-1.5 py-1.5 xl:min-w-0 xl:justify-start text-left transition hover:bg-navy-700 xl:flex-1"
        >
          <Avatar
            photo={myProfile?.photo}
            name={user?.username}
            color={userColor(myProfile ?? user)}
            size={30}
            fallback="icon"
          />
          <span className="hidden min-w-0 xl:block">
            <span className="block truncate text-sm font-semibold text-ink">{user?.username}</span>
            <span className="block text-2xs text-ink-faint">{ROLE_LABELS[role] ?? role}</span>
          </span>
        </button>
        <button
          onClick={logout}
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
          className="grid h-9 w-9 place-items-center rounded-lg text-ink-faint tactil:h-11 tactil:w-11 transition hover:bg-state-danger/10 hover:text-state-danger"
        >
          <LogOut size={17} />
        </button>
      </div>
    </aside>
  );
}
