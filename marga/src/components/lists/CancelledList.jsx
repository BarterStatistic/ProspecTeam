import { confirmar, mostrarError } from '../ui/Dialogo.jsx';
import { useMemo, useState } from 'react';
import { XCircle, Trash2, Phone, Bike, RotateCcw, CalendarX } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useData } from '../../context/DataContext.jsx';
import { canDeleteClient, canEditClient, canSeeClient, isAdmin } from '../../lib/permissions.js';
import { fullName, mensajeEliminarCliente } from '../../lib/clients.js';
import { sellerColor } from '../../lib/constants.js';
import { formatDateTime } from '../../lib/format.js';
import Card from '../ui/Card.jsx';
import Button from '../ui/Button.jsx';
import { Textarea } from '../ui/Input.jsx';
import CopyButton from '../ui/CopyButton.jsx';
import SelectorMes, { useMesVenta } from '../ui/SelectorMes.jsx';
import Avatar from '../ui/Avatar.jsx';

function CancelledRow({ client }) {
  const { user, role } = useAuth();
  const {
    updateClient,
    deleteClient,
    comisionesDeCliente,
    moveClient,
    sellerColors,
    sellerAvatars,
  } = useData();
  const [notas, setNotas] = useState(client.notasRechazo ?? '');
  // Un vendedor solo consulta sus cancelados: ni borra, ni edita la nota, ni
  // restablece el crédito.
  const editable = canEditClient(role, client, user?.username);
  const borrable = canDeleteClient(role, client, user?.username);

  // Puts the credit process back on track: the client returns to the Procesos
  // board, at its first column.
  function restoreCredit() {
    moveClient(client.id, 'procesos', 'credito_por_subir');
  }

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <XCircle size={16} className="shrink-0 text-state-danger" />
            <Avatar
              photo={sellerAvatars[client.createdBy]}
              name={client.createdBy}
              color={sellerColor(client.createdBy, sellerColors)}
              size={22}
            />
            {fullName(client)}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-muted">
            {client.phone && (
              <span className="flex items-center gap-1">
                <Phone size={11} className="text-sky2" /> {client.phone}
                <CopyButton value={client.phone} label="Copiar teléfono" size={11} />
              </span>
            )}
            {client.motorcycles && (
              <span className="flex items-center gap-1">
                <Bike size={11} className="text-sky2" /> {client.motorcycles}
              </span>
            )}
            {client.fechaCancelacion && (
              <span className="flex items-center gap-1 text-gold">
                <CalendarX size={11} /> {formatDateTime(client.fechaCancelacion)}
              </span>
            )}
          </div>
        </div>
        {borrable && (
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            onClick={async () => {
              if (await confirmar(mensajeEliminarCliente(client, comisionesDeCliente(client)), { titulo: 'Eliminar cliente', accion: 'Eliminar', peligro: true }))
                deleteClient(client.id).catch((err) => mostrarError(err.message));
            }}
            aria-label="Eliminar"
          >
            <Trash2 size={16} className="text-state-danger" />
          </Button>
        )}
      </div>

      {editable ? (
        <Textarea
          label="Notas de rechazo"
          className="mt-3"
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          onBlur={() => updateClient(client.id, { notasRechazo: notas })}
          placeholder="Motivo del rechazo…"
          rows={2}
        />
      ) : (
        <div className="mt-3">
          <p className="m-label">Notas de rechazo</p>
          <p className="whitespace-pre-line rounded-xl bg-navy-900/50 px-3 py-2 text-xs text-ink-muted">
            {client.notasRechazo || 'Sin nota de rechazo.'}
          </p>
        </div>
      )}

      {editable && (
        <div className="mt-3 flex justify-end">
          <Button variant="sky" size="sm" onClick={restoreCredit}>
            <RotateCcw size={14} /> Restablecer crédito
          </Button>
        </div>
      )}
    </Card>
  );
}

/** Fecha que decide el mes de un cancelado: cuándo se canceló. */
const fechaDeCancelacion = (c) => c.fechaCancelacion ?? c.updatedAt ?? null;

export default function CancelledList() {
  const { user, role } = useAuth();
  const { clients } = useData();
  // El vendedor solo ve los cancelados que registró o que tiene asignados.
  const todos = useMemo(
    () => clients.filter((c) => c.section === 'cancelados' && canSeeClient(role, c, user?.username)),
    [clients, role, user],
  );
  // Por defecto, solo los cancelados del mes de venta en curso.
  const selector = useMesVenta(todos, fechaDeCancelacion);
  const { enMes } = selector;
  const cancelados = useMemo(
    () =>
      todos
        .filter(enMes)
        .sort((a, b) => (fechaDeCancelacion(b) ?? 0) - (fechaDeCancelacion(a) ?? 0)),
    [todos, enMes],
  );

  return (
    <div>
      <div className="mb-3">
        <SelectorMes
          id="mes-cancelados"
          {...selector}
          onChange={selector.setMes}
          total={cancelados.length}
          unidad={['cancelado', 'cancelados']}
        />
      </div>
      {cancelados.length === 0 ? (
        <p className="px-2 py-16 text-center text-sm text-ink-faint">
          {todos.length > 0
            ? 'No hay clientes cancelados en este mes de venta.'
            : isAdmin(role)
              ? 'No hay clientes cancelados.'
              : 'No tienes clientes cancelados.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          {cancelados.map((c) => (
            <CancelledRow key={c.id} client={c} />
          ))}
        </div>
      )}
    </div>
  );
}
