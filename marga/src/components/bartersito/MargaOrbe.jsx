import { forwardRef } from 'react';

// El orbe de Marga, la asistente (estilos .m-orbe en index.css). Cambia según el estado de la
// conversación: respira mientras escucha (y crece con tu voz), gira mientras piensa y late mientras
// habla. En pausa se apaga.

const ETIQUETA = {
  escuchando: 'Marga te escucha. Toca para mandar lo que dijiste o para pausar.',
  pensando: 'Marga está pensando.',
  hablando: 'Marga está hablando. Toca para interrumpirla.',
  en_pausa: 'Conversación en pausa. Toca para seguir.',
  terminada: 'Conversación terminada. Toca para volver a platicar.',
};

const MargaOrbe = forwardRef(function MargaOrbe({ estado, onClick }, ref) {
  return (
    <button ref={ref} type="button" onClick={onClick} data-estado={estado} aria-label={ETIQUETA[estado]} className="m-orbe">
      <span className="m-orbe-halo" />
      <span className="m-orbe-nucleo" />
      <span className="m-orbe-brillo" />
    </button>
  );
});

export default MargaOrbe;

/** El orbe en chiquito, quieto: el ícono de Marga en la barra y en el encabezado del chat. */
export function MargaMini({ size = 20, activo = false, className = '' }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 rounded-full ${activo ? 'animate-pulse' : ''} ${className}`}
      style={{
        width: size,
        height: size,
        background:
          'radial-gradient(circle at 34% 28%, rgba(255,255,255,0.6), transparent 40%), conic-gradient(from 0deg, #56c6fa, #2f6fd6, #ffd11a, #56c6fa, #1b3a8a, #56c6fa)',
        boxShadow: '0 0 10px rgba(86,198,250,0.35)',
      }}
    />
  );
}
