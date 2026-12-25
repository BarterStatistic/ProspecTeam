import { useEffect, useState } from 'react';
import { Hourglass, MessageCircle, Phone, PhoneCall, PhoneOff, CheckCheck, ArrowRightCircle } from 'lucide-react';
import { useData } from '../../context/DataContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useUI } from '../../context/UIContext.jsx';
import { esDeAlex } from '../../lib/alex.js';
import { fullName } from '../../lib/clients.js';
import { canDropTo, canEditClient } from '../../lib/permissions.js';
import { enlaceWhatsApp, esperaDe, TIPOS_CONTACTO } from '../../lib/seguimiento.js';

const NIVEL = {
  ok: 'bg-white/[0.06] text-ink-muted',
  aviso: 'bg-state-warning/15 text-state-warning',
  urgente: 'bg-state-danger/15 text-state-danger',
};

/** Reloj de la tarjeta: se vuelve a calcular cada minuto. */
function useAhora() {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return ahora;
}

/** Chip con el tiempo de espera o el último contacto (solo tarjetas de Alex en Prospectos). */
export function RelojEspera({ client }) {
  const ahora = useAhora();
  const espera = esperaDe(client, ahora);
  if (!espera) return null;
  const Icon = espera.contactado ? CheckCheck : Hourglass;
  return (
    <span className={`m-chip whitespace-nowrap ${NIVEL[espera.nivel]}`}>
      <Icon size={12} /> {espera.texto}
    </span>
  );
}

const BOTON =
  'inline-flex h-[30px] min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 text-2xs font-medium transition tactil:h-11 tactil:flex-col tactil:gap-0 max-md:h-11 max-md:flex-col max-md:gap-0';

/**
 * Todo el contacto en un solo grupo: abrir WhatsApp, llamar y registrar qué
 * pasó. Antes estaba repartido en tres renglones de la tarjeta. Abrir WhatsApp
 * sigue contando como contacto. Se acomoda solo: 4 en fila o 2 × 2.
 */
export function Contacto({ client, noDrag = {}, className = '' }) {
  const { registrarContacto } = useData();
  const { user, role } = useAuth();
  const [error, setError] = useState('');

  const puede = canEditClient(role, client, user?.username);
  const enlace = enlaceWhatsApp(client, user?.username);
  const conReloj = esperaDe(client) !== null;
  if (!enlace && !client.phone && !conReloj) return null;

  const registrar = (tipo) => {
    if (!puede) return;
    setError('');
    registrarContacto(client.id, tipo).catch((err) => setError(err?.message || 'No se pudo guardar el seguimiento.'));
  };

  return (
    <div className={`min-w-0 grow ${conReloj && puede ? 'basis-full' : 'basis-[156px]'} ${className}`} {...noDrag}>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(76px, 1fr))' }}>
        {enlace && (
          <a
            href={enlace}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => registrar('whatsapp')}
            className={`${BOTON} bg-state-success/15 text-state-success hover:bg-state-success/25`}
            title="Abrir su chat en tu WhatsApp con el saludo ya escrito"
          >
            <MessageCircle size={14} className="shrink-0" /> WhatsApp
          </a>
        )}
        {client.phone && (
          <a
            href={`tel:${String(client.phone).replace(/[^\d+]/g, '')}`}
            className={`${BOTON} bg-white/[0.06] text-ink hover:bg-white/10`}
            title="Marcar a este cliente"
          >
            <Phone size={14} className="shrink-0" /> Llamar
          </a>
        )}
        {conReloj && puede && (
          <>
            <button type="button" onClick={() => registrar('llamada')} title="Registrar que ya le llamaste" className={`${BOTON} bg-white/[0.06] text-ink-muted hover:bg-white/10 hover:text-ink`}>
              <PhoneCall size={14} className="shrink-0" /> {TIPOS_CONTACTO.llamada.label}
            </button>
            <button type="button" onClick={() => registrar('sin_respuesta')} title="Registrar que no contestó" className={`${BOTON} bg-white/[0.06] text-ink-muted hover:bg-white/10 hover:text-ink`}>
              <PhoneOff size={14} className="shrink-0" /> {TIPOS_CONTACTO.sin_respuesta.label}
            </button>
          </>
        )}
      </div>
      {error && <p className="mt-1 text-2xs text-state-danger">{error}</p>}
    </div>
  );
}

/**
 * Versión de «Mi día»: reloj, contacto y «Pasar a Procesos». En el tablero ese
 * paso vive en el botón de siguiente etapa, así que ahí no se repite.
 */
export default function Seguimiento({ client, className = '' }) {
  const { moveClient } = useData();
  const { user, role } = useAuth();
  const { avisar } = useUI();
  const [error, setError] = useState('');
  const puedePasar =
    canEditClient(role, client, user?.username) && esDeAlex(client) && client.section === 'prospectos' && canDropTo(role, 'prospectos');

  const pasarAProcesos = async () => {
    setError('');
    const origen = { section: client.section, stage: client.stage };
    const nombre = (fullName(client) || 'Cliente').split(' ')[0];
    try {
      await moveClient(client.id, 'prospectos', 'proceso_comenzado');
    } catch (err) {
      setError(err?.message || 'No se pudo pasar a Procesos.');
      return;
    }
    avisar(`${nombre} → Procesos`, () => moveClient(client.id, origen.section, origen.stage));
  };

  return (
    <div className={className}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <RelojEspera client={client} />
        {puedePasar && (
          <button
            type="button"
            onClick={pasarAProcesos}
            className="ml-auto inline-flex min-h-[28px] items-center gap-1 rounded-lg bg-gold/15 px-2.5 text-2xs font-semibold text-gold transition hover:bg-gold/25 tactil:min-h-[44px] tactil:px-3"
            title="Convierte esta tarjeta en un proceso (no crees otra con el mismo teléfono)"
          >
            <ArrowRightCircle size={14} /> Pasar a Procesos
          </button>
        )}
      </div>
      <Contacto client={client} />
      {error && <p className="mt-1 text-2xs text-state-danger">{error}</p>}
    </div>
  );
}
