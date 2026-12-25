import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const WIDTHS = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

// Ventanas abiertas, de la primera a la última. Escape y el botón Atrás del
// teléfono cierran solo la de arriba (p. ej. una confirmación sobre un formulario).
const abiertas = [];
/** Cierra la ventana de arriba; dice si había alguna. */
export function cerrarVentana() {
  const cerrar = abiertas.at(-1);
  cerrar?.();
  return Boolean(cerrar);
}

export default function Modal({ open, onClose, title, size = 'md', children, footer }) {
  const alCerrar = useRef(onClose);
  alCerrar.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const cerrar = () => alCerrar.current?.();
    const onKey = (e) => e.key === 'Escape' && abiertas.at(-1) === cerrar && cerrar();
    abiertas.push(cerrar);
    // En la primera pantalla no hay a dónde volver: sin esto, Atrás saldría de la app.
    if (!window.history.state) window.history.pushState({ ventana: true }, '');
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      abiertas.splice(abiertas.indexOf(cerrar), 1);
      document.removeEventListener('keydown', onKey);
      if (!abiertas.length) document.body.style.overflow = '';
    };
  }, [open]);

  if (!open) return null;

  // Portal a <body>: un ancestro con transform (p. ej. el menú lateral animado
  // en celular, donde vive Respaldo) convierte position: fixed en relativo a
  // ese ancestro, y el modal quedaba confinado al ancho del panel.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#070E1D]/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`m-glass w-full ${WIDTHS[size]} animate-fadeIn rounded-t-2xl sm:rounded-2xl
          max-h-[92vh] overflow-hidden flex flex-col`}
      >
        <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="m-toque rounded-lg p-1.5 text-ink-muted transition hover:bg-white/5 hover:text-ink"
          >
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex items-center flex-wrap justify-end gap-2 border-t border-white/5 px-5 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
