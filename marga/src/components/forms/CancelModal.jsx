import { useEffect, useState } from 'react';
import { Ban } from 'lucide-react';
import { useData } from '../../context/DataContext.jsx';
import { fullName } from '../../lib/clients.js';
import { MOTIVOS_CANCELACION } from '../../lib/panel.js';
import Modal from '../ui/Modal.jsx';
import Button from '../ui/Button.jsx';
import { Textarea } from '../ui/Input.jsx';

export default function CancelModal({ client, onClose }) {
  const { cancelClient } = useData();
  const [notas, setNotas] = useState('');
  const [motivo, setMotivo] = useState('');

  useEffect(() => {
    if (!client) return;
    setNotas(client.notasRechazo ?? '');
    setMotivo(client.motivoCancelacion ?? '');
  }, [client]);

  async function confirm() {
    await cancelClient(client.id, notas.trim(), motivo);
    onClose();
  }

  return (
    <Modal
      open={!!client}
      onClose={onClose}
      title="Cancelar cliente"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Volver
          </Button>
          <Button variant="danger" onClick={confirm}>
            <Ban size={16} /> Mover a cancelados
          </Button>
        </>
      }
    >
      {client && (
        <div className="space-y-3">
          <p className="text-sm text-ink-muted">
            <span className="font-semibold text-ink">{fullName(client)}</span> se moverá a{' '}
            <span className="text-state-warning">Clientes cancelados</span>.
          </p>
          <fieldset>
            <legend className="mb-1.5 text-xs font-medium text-ink-muted">Motivo</legend>
            <div className="flex flex-wrap gap-1.5">
              {MOTIVOS_CANCELACION.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={motivo === id}
                  onClick={() => setMotivo(motivo === id ? '' : id)}
                  className={`min-h-[34px] rounded-full border px-3 text-xs font-medium transition tactil:min-h-[44px] ${
                    motivo === id ? 'border-gold bg-gold text-sobre' : 'border-white/15 text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <Textarea
            label="Notas de rechazo"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            placeholder="Motivo del rechazo o la cancelación…"
            rows={4}
          />
        </div>
      )}
    </Modal>
  );
}
