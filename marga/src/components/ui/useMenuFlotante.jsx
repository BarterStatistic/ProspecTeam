import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Menú anclado a un botón y dibujado en <body>, para que no lo recorte la
 * columna. Lo comparten el menú ⋮ y la lista de etapas de la tarjeta.
 */
export default function useMenuFlotante(ancho = 232) {
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const cerrar = () => setPos(null);

  function alternar() {
    if (pos) return cerrar();
    const M = 8;
    const r = ref.current.getBoundingClientRect();
    const abajo = window.innerHeight - r.bottom;
    const arriba = abajo < 320 && r.top > abajo;
    setPos({
      left: Math.min(Math.max(r.right - ancho, M), window.innerWidth - ancho - M),
      top: arriba ? 'auto' : r.bottom + 4,
      bottom: arriba ? window.innerHeight - r.top + 4 : 'auto',
      width: ancho,
      maxHeight: (arriba ? r.top : abajo) - 16,
    });
  }

  // El menú queda fijo a la pantalla: si algo se desplaza, se cierra.
  useEffect(() => {
    if (!pos) return undefined;
    const alMover = (e) => !(e.target instanceof Element && e.target.closest('[data-menu]')) && cerrar();
    const alTeclear = (e) => e.key === 'Escape' && cerrar();
    window.addEventListener('scroll', alMover, true);
    window.addEventListener('resize', cerrar);
    window.addEventListener('keydown', alTeclear);
    return () => {
      window.removeEventListener('scroll', alMover, true);
      window.removeEventListener('resize', cerrar);
      window.removeEventListener('keydown', alTeclear);
    };
  }, [pos]);

  const pintar = (contenido) =>
    pos &&
    createPortal(
      <>
        <div className="fixed inset-0 z-40" onClick={cerrar} />
        <div data-menu role="menu" style={pos} className="fixed z-50 overflow-y-auto rounded-xl border border-white/10 bg-navy-800 py-1 shadow-card">
          {contenido}
        </div>
      </>,
      document.body,
    );
  return { ref, abierto: !!pos, alternar, cerrar, pintar };
}

export function OpcionMenu({ icon: Icon, tono = 'text-ink', className = '', children, ...props }) {
  return (
    <button type="button" role="menuitem" className={`flex min-h-[36px] w-full items-center gap-2.5 px-3 text-left text-xs transition hover:bg-white/[0.06] disabled:cursor-default tactil:min-h-[46px] tactil:text-sm ${tono} ${className}`} {...props}>
      {Icon && <Icon size={16} className="shrink-0" />}
      {children}
    </button>
  );
}
