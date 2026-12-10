import { useEffect, useMemo, useState } from 'react';
import { useData } from '../../context/DataContext.jsx';
import { MODELS, SCHEMES, SCHEME_IDS, normalizarEsquema, motoPorNombre } from '../../lib/motos.js';
import { calcularFinanciamiento } from '../../lib/cotizador.js';
import {
  BASE_PRECIO_LISTA,
  BASE_MONTO_FINANCIADO,
  baseComisionDe,
  montoPrecioLista,
  tasaPrecioListaPara,
  normalizarTipoVenta,
  categoriaTasa,
  TIPOS_VENTA,
  TIPO_CREDITO,
  calcularComision,
  fechaPago,
  mesVenta,
  numeroVentaPara,
} from '../../lib/comisiones.js';
import { formatMXN, formatPct, formatDate, toDateInput, fromDateInput } from '../../lib/format.js';
import Modal from '../ui/Modal.jsx';
import Button from '../ui/Button.jsx';
import Input from '../ui/Input.jsx';
import Select from '../ui/Select.jsx';
import Checkbox from '../ui/Checkbox.jsx';

/** Opciones del selector de moto. Se arman al renderizar, no al importar el
 * módulo, porque el catálogo en línea puede reemplazar MODELS al arrancar. */
function opcionesMoto() {
  return MODELS.map((m) => ({ value: m.nombre, label: m.nombre }));
}
const ESQUEMA_OPTIONS = SCHEME_IDS.map((id) => ({ value: id, label: SCHEMES[id].label }));
/** "crédito convencional", "Motoxpress", "contado" o "MSI", para el texto de ayuda. */
function etiquetaCategoria(tipoVenta, esquemaId) {
  const cat = categoriaTasa(tipoVenta, esquemaId);
  return { convencional: 'crédito convencional', motoxpress: 'Motoxpress', contado: 'contado', msi: 'MSI' }[cat];
}
const TIPO_VENTA_OPTIONS = TIPOS_VENTA.map((t) => ({ value: t, label: t }));
const BASE_OPTIONS = [
  { value: BASE_PRECIO_LISTA, label: 'Precio de lista (+ servicio)' },
  { value: BASE_MONTO_FINANCIADO, label: 'Monto financiado (esquema anterior)' },
];

/** "HH:MM" de un timestamp, para <input type="time">. */
function toTimeInput(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Primera moto del campo de texto libre de la tarjeta, si está en el catálogo. */
function motoInicial(cliente) {
  const primera = (cliente?.motorcycles ?? '').split(',')[0]?.trim() ?? '';
  return MODELS.some((m) => m.nombre === primera) ? primera : '';
}

/**
 * Captura de "Moto Facturada": día y hora, enganche en pesos y servicio
 * preventivo. Muestra el resultado del cálculo antes de confirmar, para que
 * quien captura vea la comisión que va a generar.
 */
export default function FacturacionModal({ cliente, onClose }) {
  const {
    comisiones,
    configComisiones,
    registrarFacturacion,
    actualizarFacturacion,
  } = useData();

  const comisionPrevia = useMemo(
    () => comisiones.find((c) => c.id === cliente?.comisionId) ?? null,
    [comisiones, cliente],
  );
  const esEdicion = !!comisionPrevia;

  const [fecha, setFecha] = useState('');
  const [hora, setHora] = useState('');
  const [enganche, setEnganche] = useState('');
  const [incluyeServicio, setIncluyeServicio] = useState(false);
  const [motoNombre, setMotoNombre] = useState('');
  const [esquemaId, setEsquemaId] = useState('');
  // Crédito / Contado / MSI: decide la tasa sobre precio de lista. Default: el
  // tipo de la tarjeta; al editar, el de la comisión (las viejas eran crédito).
  const [tipoVenta, setTipoVenta] = useState(TIPO_CREDITO);
  // Sobre qué se calcula la comisión. Default: la base de Reglas de comisiones;
  // al editar, la base con la que se creó la comisión (las viejas no la
  // guardan: son de monto financiado).
  const [baseComision, setBaseComision] = useState(BASE_PRECIO_LISTA);
  const [guardando, setGuardando] = useState(false);
  // Comisión total que marca Dinamo. Vacía = la calcula Marga.
  const [comisionDinamo, setComisionDinamo] = useState('');
  const [error, setError] = useState('');
  // El enganche llega vacío al registrar una facturación nueva: sin esto, la
  // vista previa marca "Captura el enganche en pesos." en rojo desde antes de
  // que el usuario haya tecleado nada. Se enciende con la primera
  // interacción del campo y se apaga cada vez que el modal se reabre.
  const [engancheTocado, setEngancheTocado] = useState(false);
  // Punto de racha: por default sigue el cálculo automático (ventas del mes
  // del vendedor + 1). Vacío = "automático"; en cuanto se teclea algo, ese
  // valor manda tanto en la vista previa como al guardar.
  const [numeroVentaManual, setNumeroVentaManual] = useState('');

  useEffect(() => {
    if (!cliente) return;
    const base = comisionPrevia?.fechaFacturacion ?? Date.now();
    setFecha(toDateInput(base));
    setHora(toTimeInput(base));
    setEnganche(comisionPrevia?.enganche ? String(comisionPrevia.enganche) : '');
    setBaseComision(
      comisionPrevia
        ? comisionPrevia.baseComision ?? BASE_MONTO_FINANCIADO
        : baseComisionDe(configComisiones),
    );
    setTipoVenta(
      comisionPrevia
        ? comisionPrevia.tipoVenta ?? TIPO_CREDITO
        : normalizarTipoVenta(cliente.saleType),
    );
    setIncluyeServicio(comisionPrevia?.incluyeServicio ?? false);
    setMotoNombre(comisionPrevia?.moto ?? motoInicial(cliente));
    setEsquemaId(
      comisionPrevia?.esquemaId ?? normalizarEsquema(cliente.creditScheme ?? ''),
    );
    setError('');
    setGuardando(false);
    setEngancheTocado(false);
    setNumeroVentaManual('');
    setComisionDinamo(comisionPrevia?.comisionDinamo ? String(comisionPrevia.comisionDinamo) : '');
    // configComisiones no va en las dependencias: un cambio de reglas mientras
    // el modal está abierto no debe pisar lo que el usuario ya eligió.
  }, [cliente, comisionPrevia]);

  const fechaFacturacion = useMemo(() => {
    const dia = fromDateInput(fecha);
    if (!dia) return null;
    const [h, m] = (hora || '00:00').split(':').map(Number);
    return dia + h * 3_600_000 + m * 60_000;
  }, [fecha, hora]);

  // Vista previa del cálculo. Cualquier dato inválido se reporta como texto,
  // nunca revienta el modal.
  const preview = useMemo(() => {
    const monto = Number(enganche);
    const porLista = baseComision === BASE_PRECIO_LISTA;
    const esCredito = tipoVenta === TIPO_CREDITO;
    if (!motoNombre || (esCredito && !esquemaId) || !fechaFacturacion) return { error: '' };
    if (!esCredito && !porLista) {
      return { error: 'El esquema anterior (monto financiado) solo aplica a ventas a crédito.' };
    }
    const esquema = esCredito ? esquemaId : '';
    const hayEnganche = esCredito && Number.isFinite(monto) && monto > 0;
    if (!porLista && !hayEnganche) {
      // No es un error de cálculo (rango/banda): es que todavía no hay
      // enganche capturado. Se marca `esVacio` para que la vista solo lo
      // muestre en rojo después de que el usuario haya tocado el campo.
      return { error: 'Captura el enganche en pesos.', esVacio: true };
    }
    try {
      // Con base precio de lista el financiamiento es solo informativo: sin
      // enganche, o con uno fuera de las bandas del esquema, no se muestra
      // pero la comisión se calcula igual.
      let fin = null;
      let avisoFin = '';
      if (hayEnganche) {
        try {
          fin = calcularFinanciamiento({
            motoNombre,
            incluyeServicio,
            esquemaId: esquema,
            enganche: monto,
          });
        } catch (e) {
          if (!porLista) throw e;
          avisoFin = e.message;
        }
      }
      const moto = motoPorNombre(motoNombre);
      // Servicio a precio de lista (sin el descuento de una promoción), igual que la moto.
      const servicio = incluyeServicio && moto ? moto.servicio ?? 0 : 0;
      const clave = mesVenta(fechaFacturacion, configComisiones);
      // Mismo criterio que `actualizarFacturacion`/`registrarFacturacion` en
      // `src/lib/db.js`, vía `numeroVentaPara`: si la edición no cambia de mes
      // de venta, conserva el número de venta original; si cambia, recuenta
      // las ventas de ese vendedor en el mes nuevo EXCLUYENDO la propia
      // comisión que se edita.
      const numeroVentaAuto = esEdicion
        ? clave === comisionPrevia.mesVenta
          ? comisionPrevia.numeroVenta
          : numeroVentaPara(comisiones, {
              vendedor: comisionPrevia.vendedor,
              clave,
              excluirId: comisionPrevia.id,
            })
        : numeroVentaPara(comisiones, { vendedor: cliente.createdBy ?? '', clave });
      // El punto de racha se puede corregir a mano: en blanco sigue el
      // automático; con algo tecleado, ese valor manda en la vista previa y
      // al guardar.
      const manual = Number(numeroVentaManual);
      const numeroVenta =
        numeroVentaManual !== '' && Number.isInteger(manual) && manual > 0
          ? manual
          : numeroVentaAuto;
      const dinamo = Number(comisionDinamo);
      if (comisionDinamo !== '' && !(dinamo > 0)) {
        return { error: 'La comisión de Dinamo debe ser mayor a cero, o déjala vacía.' };
      }
      const com = calcularComision({
        comisionDinamo: dinamo,
        montoFinanciado: fin?.montoFinanciado ?? 0,
        esquemaId: esquema,
        numeroVenta,
        tienePromotor: !!cliente.promotorEncargado,
        base: baseComision,
        montoBase: montoPrecioLista(moto, incluyeServicio),
        tasaLista: tasaPrecioListaPara(configComisiones, tipoVenta, esquema),
      });
      return {
        error: '',
        fin,
        avisoFin,
        precioLista: moto ? moto.precioLista ?? moto.precio : 0,
        servicio,
        com,
        numeroVenta,
        numeroVentaAuto,
        pago: fechaPago(fechaFacturacion, configComisiones),
      };
    } catch (e) {
      return { error: e.message };
    }
  }, [
    motoNombre,
    esquemaId,
    tipoVenta,
    enganche,
    incluyeServicio,
    baseComision,
    fechaFacturacion,
    numeroVentaManual,
    comisionDinamo,
    cliente,
    comisiones,
    comisionPrevia,
    esEdicion,
    configComisiones,
  ]);

  const puedeGuardar = !!preview.com && !preview.error && !guardando;
  const porLista = baseComision === BASE_PRECIO_LISTA;
  const esCredito = tipoVenta === TIPO_CREDITO;

  async function guardar() {
    if (!puedeGuardar) return;
    setGuardando(true);
    setError('');
    const values = {
      fechaFacturacion,
      enganche: Number(enganche) > 0 ? Number(enganche) : null,
      incluyeServicio,
      motoNombre,
      tipoVenta,
      esquemaId: esCredito ? esquemaId : '',
      baseComision,
      comisionDinamo: comisionDinamo === '' ? null : Number(comisionDinamo),
      // Solo viaja cuando el punto de racha fue corregido a mano; en blanco,
      // `db.js` sigue calculándolo automáticamente.
      numeroVenta: preview.numeroVenta !== preview.numeroVentaAuto ? preview.numeroVenta : undefined,
    };
    try {
      if (esEdicion) await actualizarFacturacion(comisionPrevia.id, values);
      else await registrarFacturacion(cliente.id, values);
      setGuardando(false);
      onClose(true);
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  }

  return (
    <Modal
      open={!!cliente}
      onClose={() => onClose(false)}
      size="lg"
      title={esEdicion ? 'Editar facturación' : 'Moto facturada'}
      footer={
        <>
          <Button variant="ghost" onClick={() => onClose(false)}>
            Cancelar
          </Button>
          <Button variant="gold" onClick={guardar} disabled={!puedeGuardar}>
            {esEdicion ? 'Guardar cambios' : 'Registrar facturación'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-xs text-ink-faint">
          Cliente: <span className="text-ink-muted">{`${cliente?.firstName ?? ''} ${cliente?.lastName ?? ''}`.trim()}</span>
        </p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Día de facturación"
            type="date"
            required
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
          />
          <Input
            label="Hora aproximada"
            type="time"
            required
            value={hora}
            onChange={(e) => setHora(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Moto vendida"
            required
            options={opcionesMoto()}
            value={motoNombre}
            onChange={(e) => setMotoNombre(e.target.value)}
            placeholder="Selecciona el modelo"
          />
          <Select
            label="Tipo de venta"
            required
            options={TIPO_VENTA_OPTIONS}
            value={tipoVenta}
            onChange={(e) => setTipoVenta(e.target.value)}
            placeholder={null}
          />
        </div>

        {esCredito && (
          <Select
            label="Esquema de crédito"
            required
            options={ESQUEMA_OPTIONS}
            value={esquemaId}
            onChange={(e) => setEsquemaId(e.target.value)}
            placeholder="Selecciona el esquema"
          />
        )}

        <div>
          <Select
            label="Calcular comisión sobre"
            required
            options={BASE_OPTIONS}
            value={baseComision}
            onChange={(e) => setBaseComision(e.target.value)}
            placeholder={null}
          />
          <p className="mt-1 text-xs text-ink-faint">
            {porLista
              ? `Precio de lista de la moto, más el servicio si va incluido, × ${formatPct(
                  tasaPrecioListaPara(configComisiones, tipoVenta, esCredito ? esquemaId : '') * 100,
                )} (${etiquetaCategoria(tipoVenta, esCredito ? esquemaId : '')}). El enganche y las parcialidades no cambian la comisión.`
              : 'Esquema anterior: monto financiado × 3 % (Motoxpress) o 4 % (resto).'}
          </p>
        </div>

        {esCredito && (
        <Input
          label={porLista ? 'Enganche (pesos, opcional)' : 'Enganche (pesos)'}
          type="number"
          min="0"
          step="0.01"
          required={!porLista}
          value={enganche}
          onChange={(e) => {
            setEnganche(e.target.value);
            setEngancheTocado(true);
          }}
          onBlur={() => setEngancheTocado(true)}
          placeholder="Ej. 15000"
        />
        )}

        <Checkbox
          checked={incluyeServicio}
          onChange={setIncluyeServicio}
          label="Incluye servicio preventivo"
        />

        <div>
          <Input
            label="Comisión total según Dinamo (pesos)"
            type="number"
            min="0"
            step="0.01"
            value={comisionDinamo}
            onChange={(e) => setComisionDinamo(e.target.value)}
            placeholder="Vacío: la calcula Marga"
          />
          <p className="mt-1 text-xs text-ink-faint">
            Si la capturas, esta cifra manda: de ella salen la comisión del vendedor, la del
            promotor y el neto admin.
          </p>
        </div>

        <div>
          <Input
            label="Punto de racha (venta # del mes)"
            type="number"
            min="1"
            step="1"
            value={numeroVentaManual}
            onChange={(e) => setNumeroVentaManual(e.target.value)}
            placeholder={`Automático: ${preview.numeroVentaAuto ?? '—'}`}
          />
          <p className="mt-1 text-xs text-ink-faint">
            Por defecto es el número de venta calculado del mes. Solo cámbialo si necesitas
            corregirlo a mano.{' '}
            {numeroVentaManual !== '' && (
              <button
                type="button"
                onClick={() => setNumeroVentaManual('')}
                className="text-sky2 hover:underline"
              >
                Usar automático
              </button>
            )}
          </p>
        </div>

        {preview.error && (!preview.esVacio || engancheTocado) && (
          <p className="text-sm text-state-danger">{preview.error}</p>
        )}

        {preview.com && (
          <div className="rounded-xl border border-white/10 bg-navy-900/60 p-4">
            <p className="mb-2 text-xs font-medium text-ink-muted">Resultado del cálculo</p>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              {porLista && (
                <>
                  <dt className="text-ink-faint">Precio de lista</dt>
                  <dd className="text-right text-ink">{formatMXN(preview.precioLista)}</dd>
                  {preview.servicio > 0 && (
                    <>
                      <dt className="text-ink-faint">Servicio preventivo</dt>
                      <dd className="text-right text-ink">{formatMXN(preview.servicio)}</dd>
                    </>
                  )}
                  <dt className="text-ink-faint">
                    Base de comisión (× {formatPct(preview.com.tasa * 100)})
                  </dt>
                  <dd className="text-right text-sky2">{formatMXN(preview.com.montoBase)}</dd>
                </>
              )}
              {preview.fin && (
                <>
                  <dt className="text-ink-faint">Enganche</dt>
                  <dd className="text-right text-ink">
                    {formatPct(preview.fin.enganchePct)}
                  </dd>
                  <dt className="text-ink-faint">
                    Parcialidad ({preview.fin.plazoMax} {SCHEMES[esquemaId].termUnit})
                  </dt>
                  <dd className="text-right text-ink">{formatMXN(preview.fin.parcialidad)}</dd>
                  <dt className="text-ink-faint">
                    {porLista ? 'Monto financiado (informativo)' : `Monto financiado (× ${formatPct(preview.com.tasa * 100)})`}
                  </dt>
                  <dd className={`text-right ${porLista ? 'text-ink-muted' : 'text-sky2'}`}>
                    {formatMXN(preview.fin.montoFinanciado)}
                  </dd>
                </>
              )}
              {preview.avisoFin && (
                <dd className="col-span-2 text-[11px] text-state-warning">
                  Financiamiento no calculado ({preview.avisoFin}). No afecta la comisión.
                </dd>
              )}
              <dt className="text-ink-faint">Comisión total</dt>
              <dd className="text-right text-ink">{formatMXN(preview.com.comisionTotal)}</dd>
              <dt className="text-ink-faint">
                Comisión del vendedor (venta #{preview.numeroVenta} ·{' '}
                {(preview.com.porcentajeRacha * 100).toFixed(0)}%)
              </dt>
              <dd className="text-right font-semibold text-gold">
                {formatMXN(preview.com.comisionVendedor)}
              </dd>
              <dt className="text-ink-faint">
                {cliente?.promotorEncargado
                  ? `Comisión del promotor (${cliente.promotorEncargado})`
                  : 'Sin promotor'}
              </dt>
              <dd className="text-right text-ink">
                {formatMXN(preview.com.comisionPromotor)}
              </dd>
              <dt className="text-ink-faint">Neto admin</dt>
              <dd className="text-right text-ink">{formatMXN(preview.com.netoAdmin)}</dd>
              <dt className="text-ink-faint">Se paga el</dt>
              <dd className="text-right text-ink">{formatDate(preview.pago)}</dd>
            </dl>
          </div>
        )}

        {error && <p className="text-sm text-state-danger">{error}</p>}
      </div>
    </Modal>
  );
}
