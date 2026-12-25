import { useState } from 'react';
import { HelpCircle } from 'lucide-react';
import Modal from '../ui/Modal.jsx';
import { Ficha } from '../ui/Filtros.jsx';
import { ALEX_AVATAR } from '../../lib/alex.js';
import { INDICADOR, TONO_CHIP } from './ClientCard.jsx';

function Icono({ tono, etiqueta }) {
  const { Icon, clase } = INDICADOR[tono];
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <Icon size={14} className={clase} aria-hidden="true" />
      <span>{etiqueta}</span>
    </span>
  );
}

function Chip({ tono, children }) {
  return <span className={`m-chip ${TONO_CHIP[tono]}`}>{children}</span>;
}

/**
 * Simbología del tablero de Prospectos: qué significa cada foto, ícono y chip
 * de las tarjetas que sube Alex. Se abre con «?» y no ocupa un renglón fijo.
 */
export default function LeyendaProspectos() {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <Ficha onClick={() => setAbierta(true)} aria-label="Simbología" title="Qué significa cada ícono y etiqueta">
        <HelpCircle size={16} className="text-sky2" /> <span className="hidden lg:inline">Simbología</span>
      </Ficha>
      <Modal open={abierta} onClose={() => setAbierta(false)} title="Simbología de Prospectos" size="lg">
          <dl className="grid gap-x-6 gap-y-4 text-xs leading-snug text-ink-muted sm:grid-cols-2">
            <div className="flex items-center gap-2">
              <img src={ALEX_AVATAR} alt="" className="h-5 w-5 shrink-0 rounded-full object-cover" />
              <span>
                <b className="text-ink">Foto del perro:</b> lo subió Alex (el asistente de WhatsApp).
                Al pasar a Procesos lleva la foto del vendedor.
              </span>
            </div>

            <div className="space-y-1">
              <b className="text-ink">Temperatura del lead</b>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                <Icono tono="caliente" etiqueta="Caliente" />
                <Icono tono="tibio" etiqueta="Tibio" />
                <Icono tono="frio" etiqueta="Frío" />
              </div>
            </div>

            <div className="space-y-1">
              <b className="text-ink">Chat de Alex</b>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                <Icono tono="activado" etiqueta="Activado" />
                <Icono tono="desactivado" etiqueta="Desactivado" />
              </div>
            </div>

            <div className="space-y-1">
              <b className="text-ink">Le toca: …</b>
              <p>Vendedor que atiende al cliente, según el turno en que escribió.</p>
            </div>

            <div className="space-y-1">
              <b className="text-ink">Etiquetas</b>
              <div className="flex flex-wrap gap-1">
                <Chip tono="info">Catálogo enviado</Chip>
                <Chip tono="neutro">Crédito</Chip>
                <Chip tono="neutro">Motonómina</Chip>
                <Chip tono="neutro">Flex</Chip>
                <Chip tono="alerta">Requiere acción</Chip>
              </div>
              <p>
                «Catálogo enviado» solo sale en la columna Preguntas; en naranja, las alertas para
                el vendedor.
              </p>
            </div>

            <div className="space-y-1">
              <b className="text-ink">Requisitos de crédito</b>
              <div className="flex flex-wrap gap-1">
                <Chip tono="ok">Cumple requisitos</Chip>
                <Chip tono="alerta">No cumple: edad</Chip>
                <Chip tono="info">Alternativa: persona de confianza</Chip>
              </div>
              <p>
                Lo que Alex revisó con la INE y la plática (edad 20 a 68, INE vigente, municipio,
                antigüedad, buró). Quien no cumple va a las columnas «No cumple requisitos».
              </p>
            </div>

            <div className="space-y-1">
              <b className="text-ink">Resumen y datos</b>
              <p>
                El bloque «Alex:» y la lista de enganche, pago, ingresos, etc. son lo que Alex juntó
                en la conversación (solo lectura).
              </p>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <b className="text-ink">Caducidad</b>
              <p>
                Las tarjetas de Alex que nadie mueve ni edita en 7 días se eliminan solas. Mover o
                editar una tarjeta reinicia ese plazo, y al pasar a Procesos ya no caduca.
              </p>
            </div>
          </dl>
      </Modal>
    </>
  );
}
