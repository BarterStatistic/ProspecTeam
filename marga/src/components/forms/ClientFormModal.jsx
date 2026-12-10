import { useEffect, useMemo, useState } from 'react';
import { useData } from '../../context/DataContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { canAssignPromotor, isAdmin, isPromotor } from '../../lib/permissions.js';
import { emptyClient, findDuplicate, tarjetaDeAlexPorTelefono } from '../../lib/clients.js';
import { normalizarEsquema } from '../../lib/motos.js';
import { SALE_TYPES, CREDIT_SCHEMES } from '../../lib/constants.js';
import Modal from '../ui/Modal.jsx';
import Button from '../ui/Button.jsx';
import Input, { Textarea } from '../ui/Input.jsx';
import Select from '../ui/Select.jsx';
import Checkbox from '../ui/Checkbox.jsx';
import MotoPicker from '../ui/MotoPicker.jsx';
import DuplicateWarningModal from './DuplicateWarningModal.jsx';

// Only these fields are user-editable; section/stage/order/timestamps are managed
// by the data layer.
const EDITABLE = [
  'firstName',
  'lastName',
  'phone',
  'saleType',
  'creditScheme',
  'motorcycles',
  'prospectTeamSeller',
  'promotorEncargado',
  'folioDinamo',
  'notes',
  'buroAutorizado',
];

function pickEditable(values) {
  return EDITABLE.reduce((acc, k) => ({ ...acc, [k]: values[k] }), {});
}

export default function ClientFormModal({ open, initial, onClose }) {
  const {
    clients,
    createClient,
    updateClient,
    reasignarVendedor,
    sustituirCliente,
    buscarDuplicadoServidor,
    promotorUsernames,
    teamUsernames,
  } = useData();
  const { role } = useAuth();
  const [values, setValues] = useState(emptyClient());
  const [error, setError] = useState('');
  const [dupMatch, setDupMatch] = useState(null);
  const [buscando, setBuscando] = useState(false);

  const isEdit = !!initial?.id;

  // El admin cambia a qué vendedor le pertenece el cliente (`createdBy`).
  const showVendedor = isEdit && isAdmin(role);
  const vendedorOptions = useMemo(() => {
    const current = values.createdBy;
    const base = [...teamUsernames].sort((a, b) => a.localeCompare(b));
    return current && !base.includes(current) ? [...base, current] : base;
  }, [teamUsernames, values.createdBy]);

  // "Promotor encargado" only applies to the Procesos board.
  const showPromotor = values.section === 'procesos' && canAssignPromotor(role);

  // Keep a stored name that no longer matches a promotor account (renamed or
  // deleted user) in the list, so opening the form doesn't silently clear it.
  const promotorOptions = useMemo(() => {
    const current = values.promotorEncargado;
    if (current && !promotorUsernames.includes(current)) {
      return [...promotorUsernames, current];
    }
    return promotorUsernames;
  }, [promotorUsernames, values.promotorEncargado]);

  useEffect(() => {
    if (open) {
      // Merge over emptyClient() (not just `initial ?? emptyClient()`): un
      // cliente guardado antes de que existiera un campo nuevo (p. ej.
      // promotorEncargado, agregado sin migración) no lo trae en su registro,
      // así que `initial.promotorEncargado` es `undefined`. Firestore's
      // updateDoc() rechaza cualquier valor `undefined` en el patch, así que
      // guardar esa edición fallaba en silencio: el botón "Guardar cambios"
      // parecía roto sin ningún mensaje de error.
      const base = { ...emptyClient(), ...initial };
      setValues({ ...base, creditScheme: normalizarEsquema(base.creditScheme ?? '') });
      setError('');
      setDupMatch(null);
    }
  }, [open, initial]);

  const set = (key) => (val) => setValues((v) => ({ ...v, [key]: val }));
  const setInput = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));

  function validate() {
    // Las tarjetas que llegan de Dinamo no traen teléfono (la bandeja no lo
    // muestra): con folio, el teléfono es opcional.
    const sinTelefonoOk = !!String(values.folioDinamo ?? '').trim();
    if (!values.firstName?.trim() || !values.lastName?.trim() || (!values.phone?.trim() && !sinTelefonoOk)) {
      setError('Nombre(s), apellidos y teléfono son obligatorios.');
      return false;
    }
    if (values.folioDinamo && !/^\d+$/.test(String(values.folioDinamo).trim())) {
      setError('El folio de Dinamo lleva solo números.');
      return false;
    }
    setError('');
    return true;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!validate()) return;
    // Duplicate check only on new clients (exclude self on edit is implicit).
    if (!isEdit) {
      // Un cliente que Alex ya subió no se captura de nuevo: se convierte su tarjeta.
      const deAlex = tarjetaDeAlexPorTelefono(clients, values.phone);
      if (deAlex) {
        setDupMatch({ client: deAlex, reason: 'teléfono', bloquea: true });
        return;
      }
      const match = findDuplicate(clients, values);
      if (match) {
        setDupMatch(match);
        return;
      }
      // Las tarjetas de otros vendedores ya no llegan a este equipo: el servidor revisa todas.
      if (buscando) return;
      setBuscando(true);
      try {
        const remoto = await buscarDuplicadoServidor(values);
        if (remoto) {
          setDupMatch(remoto);
          return;
        }
      } finally {
        setBuscando(false);
      }
    }
    save();
  }

  async function save() {
    try {
      if (isEdit) {
        await updateClient(initial.id, pickEditable(values));
        if (showVendedor && (values.createdBy ?? '') !== (initial.createdBy ?? '')) {
          await reasignarVendedor(initial.id, values.createdBy ?? '');
        }
      } else {
        await createClient(values);
      }
      onClose();
    } catch (e) {
      // Sin esto, un error del store (p. ej. Firestore rechazando el patch)
      // se perdía en silencio y el botón "Guardar cambios" parecía no hacer
      // nada: el modal se quedaba abierto sin ninguna pista de qué pasó.
      setError(e.message || 'No se pudo guardar el cliente.');
    }
  }

  return (
    <>
      <Modal
        open={open && !dupMatch}
        onClose={onClose}
        title={isEdit ? 'Editar cliente' : 'Agregar cliente'}
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="gold" onClick={handleSubmit} disabled={buscando}>
              {isEdit ? 'Guardar cambios' : buscando ? 'Revisando…' : 'Agregar'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Nombre(s)"
              required
              value={values.firstName}
              onChange={setInput('firstName')}
              placeholder="Juan"
            />
            <Input
              label="Apellidos"
              required
              value={values.lastName}
              onChange={setInput('lastName')}
              placeholder="Pérez López"
            />
          </div>

          <Input
            label="Número de teléfono"
            required
            type="tel"
            value={values.phone}
            onChange={setInput('phone')}
            placeholder="844 123 4567"
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Tipo de venta"
              options={SALE_TYPES}
              value={values.saleType}
              onChange={setInput('saleType')}
              placeholder="Opcional"
            />
            <Select
              label="Esquema de crédito"
              options={CREDIT_SCHEMES}
              value={values.creditScheme}
              onChange={setInput('creditScheme')}
              placeholder="Opcional"
            />
          </div>

          <MotoPicker value={values.motorcycles ?? ''} onChange={set('motorcycles')} />

          <Input
            label="Vendedor Prospect Team"
            value={values.prospectTeamSeller ?? ''}
            onChange={setInput('prospectTeamSeller')}
            placeholder="Opcional"
          />

          {showVendedor && (
            <Select
              label="Vendedor (a quién le pertenece)"
              options={vendedorOptions}
              value={values.createdBy ?? ''}
              onChange={setInput('createdBy')}
              placeholder="Sin asignar"
            />
          )}

          {values.section === 'procesos' && (
            <Input
              label="Folio de Dinamo"
              inputMode="numeric"
              value={values.folioDinamo ?? ''}
              onChange={(e) => setValues((v) => ({ ...v, folioDinamo: e.target.value.replace(/\D/g, '') }))}
              placeholder="Se llena solo al aparecer en la bandeja"
            />
          )}

          {showPromotor && (
            <div>
              <Select
                label="Promotor encargado"
                options={promotorOptions}
                value={values.promotorEncargado ?? ''}
                onChange={setInput('promotorEncargado')}
                placeholder="Sin asignar"
              />
              {promotorOptions.length === 0 && (
                <p className="mt-1 text-[11px] text-ink-faint">
                  Aún no hay usuarios con rol Promotor. Créalos en el Gestor de usuarios.
                </p>
              )}
            </div>
          )}

          <Textarea
            label="Notas"
            value={values.notes}
            onChange={setInput('notes')}
            placeholder="Comentarios, seguimiento, detalles…"
          />

          <Checkbox
            checked={!!values.buroAutorizado}
            onChange={set('buroAutorizado')}
            label="Buró de crédito autorizado"
          />

          {error && <p className="text-sm text-state-danger">{error}</p>}

          {/* Hidden submit so Enter submits the form */}
          <button type="submit" className="hidden" aria-hidden="true" />
        </form>
      </Modal>

      <DuplicateWarningModal
        match={dupMatch}
        onCancel={() => setDupMatch(null)}
        capturaEnProcesos={values.section === 'procesos'}
        onSustituir={async ({ aProcesos }) => {
          const tarjeta = dupMatch?.client;
          try {
            // Pasa a ser de quien la captura; el promotor no es vendedor, conserva el dueño.
            await sustituirCliente(tarjeta.id, values, {
              aProcesos: aProcesos || values.section === 'procesos',
              vendedor: isPromotor(role) ? null : undefined,
              // Si es de otro vendedor, este equipo no la tiene: se manda la que regresó el servidor.
              actual: tarjeta,
            });
            setDupMatch(null);
            onClose();
          } catch (e) {
            setDupMatch(null);
            setError(e.message || 'No se pudo sustituir el cliente.');
          }
        }}
        onConfirm={() => {
          setDupMatch(null);
          save();
        }}
      />
    </>
  );
}
