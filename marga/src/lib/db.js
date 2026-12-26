// Domain layer over the shared store (Firestore or demo). Section + stage
// position a card, `order` sorts it within a column. Every high-level action
// funnels through here so the auto-transition rules live in exactly one place.
// Records carry `createdBy` (who registered the client) and `updatedAt`
// ("última modificación"), stamped automatically on every write.

import { AUTO_TRANSITIONS, ROLES } from './constants.js';
import { store } from './store/index.js';
import { calcularFinanciamiento, precioServicio } from './cotizador.js';
import {
  CONFIG_DEFAULT,
  BASE_PRECIO_LISTA,
  BASE_MONTO_FINANCIADO,
  baseComisionDe,
  baseGuardada,
  montoPrecioLista,
  tasaPrecioListaPara,
  normalizarTipoVenta,
  TIPO_CREDITO,
  calcularComision,
  mesVenta,
  fechaPago,
  numeroVentaPara,
  cambiosDeMesVenta,
} from './comisiones.js';
import { motoPorNombre } from './motos.js';
import { datosDeSustitucion, parcheReasignacion, tarjetaDeAlexPorTelefono } from './clients.js';
import { isAdmin } from './permissions.js';
import { esEstadoValido } from './disponibilidad.js';
import { parcheContacto } from './seguimiento.js';
import {
  TIPOS,
  mensajeColumna,
  mensajeEntrega,
  mensajeFacturacion,
  mensajeEdicion,
  mensajeProcesoNuevo,
  mensajeCitaNueva,
} from './notificaciones.js';

const now = () => Date.now();
const uuid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const MAX_NOTIFICACIONES = 100;

/** "Nombre Apellido" de un registro de cliente. */
function nombreDe(cliente) {
  return `${cliente?.firstName ?? ''} ${cliente?.lastName ?? ''}`.trim() || 'Sin nombre';
}

/**
 * Crea una notificación para el vendedor dueño de la tarjeta y poda las viejas.
 * No se autonotifica: si el actor es el propio destinatario, no escribe nada.
 */
export async function notificar({ destinatario, tipo, mensaje, clienteId, citaId, actor }) {
  if (!destinatario) return;
  if (actor && actor === destinatario) return;

  const record = {
    id: uuid(),
    destinatario,
    tipo,
    mensaje,
    clienteId: clienteId ?? '',
    createdAt: now(),
    leida: false,
  };
  if (citaId) record.citaId = citaId;
  await store.setNotificacion(record);

  const mias = store
    .getNotificaciones()
    .filter((n) => n.destinatario === destinatario)
    .sort((a, b) => b.createdAt - a.createdAt);
  if (mias.length > MAX_NOTIFICACIONES) {
    await store.deleteNotificaciones(mias.slice(MAX_NOTIFICACIONES).map((n) => n.id));
  }
}

/**
 * Avisa a cada administrador de algo que hizo un vendedor (pasar un prospecto
 * a Procesos, agendar una cita). Solo dispara cuando el actor es vendedor: lo
 * que hacen el admin o un promotor no se reporta.
 */
async function notificarAdmins(actor, aviso) {
  if (actor?.role !== ROLES.VENDEDOR) return;
  const admins = store
    .getUsers()
    .filter((u) => u.role === ROLES.ADMIN && u.username)
    .map((u) => u.username);
  for (const destinatario of admins) {
    await notificar({ ...aviso, destinatario, actor: actor.username ?? '' });
  }
}

/** Marca como leídas las notificaciones indicadas. */
export async function marcarNotificacionesLeidas(ids) {
  await store.patchNotificaciones(ids.map((id) => ({ id, patch: { leida: true } })));
}

/** Resolve an auto-transition. Returns the effective { section, stage }. */
export function resolveTransition(section, stage) {
  return AUTO_TRANSITIONS[`${section}:${stage}`] ?? { section, stage };
}

/** Next free order value at the end of a column (from the live mirror). */
function nextOrder(section, stage) {
  const items = store.getClients().filter((c) => c.section === section && c.stage === stage);
  return items.length ? Math.max(...items.map((c) => c.order ?? 0)) + 1 : 0;
}

/**
 * Create a client from form values. Applies any auto-transition, appends to
 * the end of its column, stamps timestamps and records who registered it.
 * Returns the stored record.
 */
export async function createClient(values, actor = null) {
  const deAlex = tarjetaDeAlexPorTelefono(store.getClients(), values.phone);
  if (deAlex) {
    throw new Error(
      `Alex ya subió a ${nombreDe(deAlex)} con ese teléfono. Conviértelo con "Pasar a Procesos" en su tarjeta.`,
    );
  }
  const target = resolveTransition(values.section, values.stage);
  const ts = now();
  const record = {
    id: uuid(),
    firstName: (values.firstName ?? '').trim(),
    lastName: (values.lastName ?? '').trim(),
    phone: (values.phone ?? '').trim(),
    saleType: values.saleType || '',
    creditScheme: values.creditScheme || '',
    motorcycles: (values.motorcycles ?? '').trim(),
    prospectTeamSeller: (values.prospectTeamSeller ?? '').trim(),
    promotorEncargado: (values.promotorEncargado ?? '').trim(),
    folioDinamo: String(values.folioDinamo ?? '').trim(),
    notes: values.notes ?? '',
    buroAutorizado: !!values.buroAutorizado,
    engancheDejado: !!values.engancheDejado,
    section: target.section,
    stage: target.stage,
    order: nextOrder(target.section, target.stage),
    llegoAColumna: ts,
    createdAt: ts,
    updatedAt: ts,
    createdBy: actor?.username ?? '',
    fechaInicioProceso: target.section === 'ventas' ? ts : null,
    fechaEntrega: target.section === 'ventas' ? ts : null,
    notasPostVenta: '',
    notasRechazo: '',
    fechaCancelacion: null,
    fechaFacturacion: null,
    comisionId: null,
  };
  await store.setClient(record);
  if (record.section === 'procesos') {
    await notificarAdmins(actor, {
      tipo: TIPOS.PROCESO_NUEVO,
      mensaje: mensajeProcesoNuevo(actor?.username ?? '', nombreDe(record)),
      clienteId: record.id,
    });
  }
  return record;
}

/**
 * Patch user-editable fields; always refreshes updatedAt ("última modificación").
 *
 * El promotor no es un precio: es un dato de la venta, no algo que se congele
 * al facturar. Si el patch cambia `promotorEncargado` de un cliente que ya
 * tiene `comisionId`, recalcula en esa comisión SOLO `promotor`,
 * `comisionPromotor` y `netoAdmin`, con `calcularComision` sobre el
 * `montoFinanciado`, `esquemaId` y `numeroVenta` ya congelados de la
 * comisión — ningún otro importe se toca.
 */
/**
 * Registra que el vendedor contactó al cliente (ver lib/seguimiento.js). El
 * contacto ocurre en el WhatsApp del vendedor, fuera de Marga: este registro
 * es lo único que lo deja a la vista del equipo.
 */
export async function registrarContacto(id, tipo, actor = null) {
  const current = store.getClients().find((c) => c.id === id);
  if (!current) return;
  const ts = now();
  await store.patchClient(id, { ...parcheContacto(current, tipo, actor?.username, ts), updatedAt: ts });
}

export async function updateClient(id, patch, actor = null) {
  const current = store.getClients().find((c) => c.id === id);
  await store.patchClient(id, { ...patch, updatedAt: now() });
  if (!current) return;

  if (
    Object.prototype.hasOwnProperty.call(patch, 'promotorEncargado') &&
    current.comisionId
  ) {
    const promotorNuevo = (patch.promotorEncargado ?? '').trim();
    if (promotorNuevo !== (current.promotorEncargado ?? '')) {
      const comisionPrevia = store
        .getComisiones()
        .find((c) => c.id === current.comisionId);
      if (comisionPrevia) {
        const recalc = calcularComision({
          ...baseGuardada(comisionPrevia),
          numeroVenta: comisionPrevia.numeroVenta,
          tienePromotor: !!promotorNuevo,
        });
        await store.patchComision(current.comisionId, {
          promotor: promotorNuevo,
          comisionPromotor: recalc.comisionPromotor,
          netoAdmin: recalc.netoAdmin,
        });
      }
    }
  }

  await notificar({
    destinatario: current.createdBy,
    actor: actor?.username ?? '',
    tipo: TIPOS.EDICION,
    mensaje: mensajeEdicion(nombreDe(current), actor?.username ?? 'Alguien'),
    clienteId: id,
  });
}

/**
 * Cambia el vendedor al que le pertenece un cliente (`createdBy`, el campo que
 * decide quién lo ve, su color y a quién se le paga la comisión). Ver
 * `parcheReasignacion` en clients.js. Si ya está facturado, la comisión pasa al
 * nuevo vendedor (sin renumerar el mes: eso lo hace "Renumerar" en Comisiones).
 */
export async function reasignarVendedor(id, nuevoVendedor, actor = null) {
  const current = store.getClients().find((c) => c.id === id);
  if (!current) return;
  const nuevo = String(nuevoVendedor ?? '').trim();
  if (nuevo === (current.createdBy ?? '')) return;
  await store.patchClient(id, { ...parcheReasignacion(current, nuevo), updatedAt: now() });
  if (current.comisionId && store.getComisiones().some((c) => c.id === current.comisionId)) {
    await store.patchComision(current.comisionId, { vendedor: nuevo });
  }
  await notificar({
    destinatario: nuevo,
    actor: actor?.username ?? '',
    tipo: TIPOS.EDICION,
    mensaje: `${nombreDe(current)} ahora es tu cliente`,
    clienteId: id,
  });
}

/**
 * Captura repetida: el cliente ya existe (p. ej. llegó con Alejandro y lo atendió
 * Manuel). En vez de crear otra tarjeta, la existente se SUSTITUYE: toma los
 * datos nuevos que no vengan vacíos, pasa a ser del vendedor que la captura y,
 * con `aProcesos`, se pasa de Prospectos (o Cancelados) a Procesos.
 * `vendedor`: a quién queda (por omisión, quien captura); `null` conserva el
 * dueño actual (lo usa el promotor, que no es vendedor).
 */
export async function sustituirCliente(id, values, actor = null, { aProcesos = false, vendedor, actual } = {}) {
  const enEspejo = store.getClients().find((c) => c.id === id);
  // `actual`: tarjeta de otro vendedor que este no ve (la regresó buscarDuplicadoServidor). Se sustituye
  // en el servidor, que comprueba que coincide con lo capturado (supabase/marga_rls_vendedor.sql).
  const current = enEspejo ?? (actual?.id === id ? actual : null);
  if (!current) throw new Error('El cliente ya no existe.');
  const nuevo = vendedor === undefined ? (actor?.username ?? '') : String(vendedor ?? '').trim();
  const patch = { ...datosDeSustitucion(values, current), updatedAt: now() };
  if (nuevo && nuevo !== (current.createdBy ?? '')) {
    Object.assign(patch, parcheReasignacion({ ...current, ...patch }, nuevo));
  }
  const mover = aProcesos && current.section !== 'procesos' && current.section !== 'ventas';
  if (!enEspejo) {
    if (typeof store.sustituirAjeno !== 'function') throw new Error('El cliente ya no existe.');
    const movimiento = mover ? parcheMovimiento(current, 'prospectos', 'proceso_comenzado') : null;
    const cambio = movimiento ? { ...patch, ...movimiento.patch } : patch;
    const prueba = { telefono: values?.phone ?? '', nombre: `${values?.firstName ?? ''} ${values?.lastName ?? ''}`.trim() };
    await store.sustituirAjeno(id, prueba, cambio);
    if (patch.createdBy !== undefined && current.comisionId && store.getComisiones().some((c) => c.id === current.comisionId)) {
      await store.patchComision(current.comisionId, { vendedor: nuevo });
    }
    if (movimiento) await avisarMovimiento(id, { ...current, ...patch }, movimiento.target, actor);
    return;
  }
  await store.patchClient(id, patch);
  // Si la comisión ya es de quien queda no hay nada que escribir (y al vendedor la
  // base no se lo permite). De una venta ajena el vendedor no recibe la comisión:
  // sigue a nombre de quien la facturó hasta que el admin reasigne.
  const comision = current.comisionId
    ? store.getComisiones().find((c) => c.id === current.comisionId)
    : null;
  if (patch.createdBy !== undefined && comision && comision.vendedor !== nuevo) {
    await store.patchComision(comision.id, { vendedor: nuevo });
  }
  if (mover) {
    await moveClient(id, 'prospectos', 'proceso_comenzado', actor);
  }
}

/**
 * Aviso de duplicado contra TODOS los clientes, también los de otros vendedores que la base ya no le
 * deja ver a este (supabase/marga_rls_vendedor.sql). Regresa `{ client, reason, bloquea }` como
 * findDuplicate / tarjetaDeAlexPorTelefono, o null. Si el servidor no tiene la función (demo, o el SQL
 * aún no se aplica) o falla, regresa null: el aviso se queda con lo que ya revisó la app.
 */
export async function buscarDuplicadoServidor(values) {
  if (typeof store.buscarDuplicado !== 'function') return null;
  const nombre = `${values?.firstName ?? ''} ${values?.lastName ?? ''}`.trim();
  let r;
  try {
    r = await store.buscarDuplicado(values?.phone ?? '', nombre);
  } catch {
    return null;
  }
  if (r?.alex?.id) return { client: r.alex, reason: 'teléfono', bloquea: true };
  if (r?.duplicado?.client?.id) return { client: r.duplicado.client, reason: r.duplicado.reason };
  return null;
}

/**
 * Comisiones ligadas a un cliente: la de su `comisionId` y cualquier otra con
 * su `clienteId` (p. ej. una huérfana de una escritura parcial).
 */
export function comisionesDeCliente(cliente, comisiones = store.getComisiones()) {
  if (!cliente) return [];
  return comisiones.filter(
    (c) => c.clienteId === cliente.id || (cliente.comisionId && c.id === cliente.comisionId),
  );
}

/**
 * Elimina un cliente. Si tiene comisión, solo el admin puede hacerlo y la
 * comisión se borra junto con la tarjeta (en una sola escritura): antes la
 * comisión quedaba huérfana, seguía contando en la nómina y en la racha, y ya
 * no se podía editar. Igual que `eliminarComision`, no renumera el mes.
 */
export async function deleteClient(id, actor = null) {
  const cliente = store.getClients().find((c) => c.id === id) ?? { id, comisionId: null };
  const ligadas = comisionesDeCliente(cliente);
  if (ligadas.length === 0) {
    await store.deleteClient(id);
    return;
  }
  if (!isAdmin(actor?.role)) {
    throw new Error(
      'Este cliente ya tiene una comisión registrada; solo el administrador puede eliminarlo.',
    );
  }
  await store.deleteClientConComisiones(id, ligadas.map((c) => c.id));
}

/**
 * Move a client to a target section/stage, applying auto-transition rules and
 * appending to the end of the destination column. Stamps delivery/start dates
 * when a client first lands in "Ventas concretadas".
 */
export async function moveClient(id, toSection, toStage, actor = null) {
  const current = store.getClients().find((c) => c.id === id);
  if (!current) return resolveTransition(toSection, toStage);
  const { target, patch } = parcheMovimiento(current, toSection, toStage);
  await store.patchClient(id, patch);
  await avisarMovimiento(id, current, target, actor);
  return target;
}

/** El cambio de una tarjeta al moverla: columna, orden al final de ella y sellos de fecha. */
function parcheMovimiento(current, toSection, toStage) {
  const target = resolveTransition(toSection, toStage);
  const patch = {
    section: target.section,
    stage: target.stage,
    order: nextOrder(target.section, target.stage),
    updatedAt: now(),
  };
  // Prospectos se acomoda como pila: lo que acaba de llegar va arriba.
  if (target.section !== current.section || target.stage !== current.stage) {
    patch.llegoAColumna = patch.updatedAt;
  }
  if (target.section === 'ventas') {
    if (!current.fechaInicioProceso) patch.fechaInicioProceso = current.createdAt ?? now();
    if (!current.fechaEntrega) patch.fechaEntrega = now();
  }
  // Leaving "cancelados" (e.g. "Restablecer crédito") clears the cancellation stamp.
  if (current.section === 'cancelados' && target.section !== 'cancelados') {
    patch.fechaCancelacion = null;
  }
  return { target, patch };
}

/** Avisos de un movimiento (`current` = la tarjeta antes de moverla). */
async function avisarMovimiento(id, current, target, actor) {
  const destinatario = current.createdBy;
  const nombre = nombreDe(current);
  const quien = actor?.username ?? '';
  // Un prospecto que entra a Procesos (soltarlo en "Proceso comenzado").
  if (target.section === 'procesos' && current.section !== 'procesos') {
    await notificarAdmins(actor, {
      tipo: TIPOS.PROCESO_NUEVO,
      mensaje: mensajeProcesoNuevo(quien, nombre),
      clienteId: id,
    });
  }
  if (target.section === 'ventas') {
    await notificar({
      destinatario,
      actor: quien,
      tipo: TIPOS.ENTREGA,
      mensaje: mensajeEntrega(nombre),
      clienteId: id,
    });
  } else if (target.section === 'procesos' && target.stage !== current.stage) {
    await notificar({
      destinatario,
      actor: quien,
      tipo: TIPOS.COLUMNA,
      mensaje: mensajeColumna(nombre, target.stage),
      clienteId: id,
    });
  }
}

/**
 * Persist a drag that stays inside the same board (non auto-transition).
 * Rewrites `order` for every card in the destination column so the drop index
 * sticks. Only the moved card is re-stamped, and only when its stage changed.
 */
export async function applyBoardReorder(
  { movedId, toStage, stageChanged, orderedIds },
  actor = null,
) {
  const ts = now();
  await store.patchClients(
    orderedIds.map((id, i) => ({
      id,
      patch:
        id === movedId && stageChanged
          ? { order: i, stage: toStage, updatedAt: ts, llegoAColumna: ts }
          : { order: i },
    })),
  );

  if (!stageChanged) return;
  const movido = store.getClients().find((c) => c.id === movedId);
  if (!movido) return;
  await notificar({
    destinatario: movido.createdBy,
    actor: actor?.username ?? '',
    tipo: TIPOS.COLUMNA,
    mensaje: mensajeColumna(nombreDe(movido), toStage),
    clienteId: movedId,
  });
}

/** Move a client to "Clientes cancelados" with a rejection note, stamping the cancellation date. */
export async function cancelClient(id, notasRechazo = '', motivoCancelacion = '') {
  const ts = now();
  await store.patchClient(id, {
    section: 'cancelados',
    stage: '',
    order: nextOrder('cancelados', ''),
    notasRechazo,
    motivoCancelacion,
    fechaCancelacion: ts,
    updatedAt: ts,
  });
}

// ---------------------------------------------------------------------------
// Citas (appointments) — standalone records, not linked to client cards.
// ---------------------------------------------------------------------------

/** Create an appointment. Returns the stored record. */
export async function createCita(values, actor = null) {
  const ts = now();
  const record = {
    id: uuid(),
    clientName: (values.clientName ?? '').trim(),
    phone: (values.phone ?? '').trim(),
    motorcycle: (values.motorcycle ?? '').trim(),
    description: values.description ?? '',
    fechaCita: values.fechaCita,
    hasTime: !!values.hasTime,
    ineImage: values.ineImage ?? '',
    atendida: false,
    notaAtencion: '',
    fechaAtencion: null,
    createdBy: actor?.username ?? '',
    createdAt: ts,
    updatedAt: ts,
  };
  await store.setCita(record);
  await notificarAdmins(actor, {
    tipo: TIPOS.CITA_NUEVA,
    mensaje: mensajeCitaNueva(
      actor?.username ?? '',
      record.clientName || 'un cliente',
      record.fechaCita,
      record.hasTime,
    ),
    citaId: record.id,
  });
  return record;
}

/** Patch an appointment; always refreshes updatedAt. */
export async function updateCita(id, patch) {
  await store.patchCita(id, { ...patch, updatedAt: now() });
}

export async function deleteCita(id) {
  await store.deleteCita(id);
}

// ---------------------------------------------------------------------------
// Buró Automático — log de solo-apéndice de autorizaciones generadas. No es
// data operativa del Kanban: deliberadamente queda fuera de exportAll/importAll.
// ---------------------------------------------------------------------------

/** Registra una autorización de Buró generada (evento "fin" del llenado). */
export async function createBuroAutorizacion(values, actor = null) {
  const record = {
    id: uuid(),
    createdAt: now(),
    createdBy: actor?.username ?? '',
    nombreCompleto: (values.nombreCompleto ?? '').trim(),
    rfc: values.rfc ?? '',
    curp: values.curp ?? '',
    via: values.via === 'servicio' ? 'servicio' : 'extension',
  };
  await store.setBuroAutorizacion(record);
  return record;
}

// ---------------------------------------------------------------------------
// Comisiones — una por venta facturada. Los importes se congelan al crearlas
// (dependen de precios y factores que cambian); la fecha de pago se deriva
// siempre de la configuración vigente, para que una excepción de corte se
// refleje sin reescribir documentos.
// ---------------------------------------------------------------------------

/** Configuración vigente, con los defaults rellenados. */
export function configComisiones() {
  return { ...CONFIG_DEFAULT, ...(store.getConfig() ?? {}) };
}

export function guardarConfigComisiones(patch) {
  return store.setConfig(patch);
}

/** Entero positivo: descarta el valor automático (`undefined`/`null`) y cualquier basura. */
function numeroVentaManualValido(v) {
  return Number.isInteger(v) && v > 0;
}

/** Arma el objeto de comisión a partir de los datos capturados al facturar. */
function construirComision({ cliente, values, config, numeroVenta, id, actor }) {
  const moto = motoPorNombre(values.motoNombre);
  if (!moto) throw new Error(`La moto "${values.motoNombre}" no está en el catálogo.`);

  // La base viene del modal (default: la de la configuración; al editar, la
  // de la comisión original). Sin valor válido, manda la configuración.
  const base = values.baseComision
    ? baseComisionDe({ baseComision: values.baseComision })
    : baseComisionDe(config);
  const porLista = base === BASE_PRECIO_LISTA;
  // Contado y MSI no llevan esquema de crédito ni financiamiento.
  // Sin tipo en `values` se toma el de la tarjeta (`saleType`).
  const tipoVenta = normalizarTipoVenta(values.tipoVenta ?? cliente.saleType);
  const esCredito = tipoVenta === TIPO_CREDITO;
  if (!esCredito && !porLista) {
    throw new Error('El esquema anterior (monto financiado) solo aplica a ventas a crédito.');
  }
  const esquemaId = esCredito ? values.esquemaId : '';
  if (esCredito && !esquemaId) throw new Error('Selecciona el esquema de crédito.');
  // Con base precio de lista el enganche es solo informativo: puede venir
  // vacío, y un enganche fuera de las bandas del esquema no bloquea la venta.
  let fin = null;
  if (esCredito) {
    try {
      fin = calcularFinanciamiento({
        motoNombre: values.motoNombre,
        incluyeServicio: values.incluyeServicio,
        esquemaId,
        enganche: values.enganche,
      });
    } catch (e) {
      if (!porLista) throw e;
    }
  }
  if (porLista && !(values.enganche > 0)) fin = null;
  const servicio = values.incluyeServicio ? precioServicio(moto) : 0;
  const promotor = cliente.promotorEncargado ?? '';
  const comisionDinamo = values.comisionDinamo > 0 ? values.comisionDinamo : null;
  const com = calcularComision({
    comisionDinamo,
    montoFinanciado: fin?.montoFinanciado ?? 0,
    esquemaId,
    numeroVenta,
    tienePromotor: !!promotor,
    base,
    montoBase: montoPrecioLista(moto, !!values.incluyeServicio),
    tasaLista: tasaPrecioListaPara(config, tipoVenta, esquemaId),
  });

  return {
    id,
    clienteId: cliente.id,
    clienteNombre: nombreDe(cliente),
    vendedor: cliente.createdBy ?? '',
    promotor,
    moto: values.motoNombre,
    precioLista: moto.precioLista ?? moto.precio,
    incluyeServicio: !!values.incluyeServicio,
    servicioPreventivo: servicio,
    tipoVenta,
    esquemaId,
    enganche: values.enganche > 0 ? values.enganche : null,
    enganchePct: fin?.enganchePct ?? null,
    plazoMax: fin?.plazoMax ?? null,
    parcialidad: fin?.parcialidad ?? null,
    montoFinanciado: fin?.montoFinanciado ?? null,
    baseComision: com.base,
    montoBase: com.montoBase,
    tasa: com.tasa,
    comisionTotal: com.comisionTotal,
    comisionDinamo,
    numeroVenta,
    nivelRacha: com.nivelRacha,
    porcentajeRacha: com.porcentajeRacha,
    comisionVendedor: com.comisionVendedor,
    comisionPromotor: com.comisionPromotor,
    netoAdmin: com.netoAdmin,
    fechaFacturacion: values.fechaFacturacion,
    mesVenta: mesVenta(values.fechaFacturacion, config),
    createdAt: now(),
    createdBy: actor?.username ?? '',
  };
}

/**
 * Registra la facturación de una venta: crea la comisión, estampa la tarjeta y
 * notifica al vendedor con el monto y la fecha de pago.
 *
 * Idempotente por cliente. Las tres escrituras (comisión, tarjeta,
 * notificación) no son atómicas — si una llamada anterior alcanzó a crear la
 * comisión pero se cortó antes de estampar la tarjeta (p. ej. se cayó la
 * conexión entre el `setComision` y el `patchClient`), un reintento con el
 * mismo `clienteId` NO debe crear una segunda comisión: `numeroVentaPara` la
 * contaría, e infla el `numeroVenta` —y por tanto la racha— tanto de esta
 * venta como, vía `renumerarMes`, de TODAS las ventas de ese vendedor en el
 * mes. La comisión huérfana además nunca se limpiaría sola.
 * Por eso, si ya existe una comisión para este cliente, el reintento
 * actualiza esa misma comisión (vía `actualizarFacturacion`, que conserva su
 * `id` y ya deja la tarjeta estampada) en vez de crear otra, y el aviso al
 * vendedor solo se manda si todavía no existe una notificación de
 * facturación para este cliente — así una llamada duplicada (tras éxito
 * total, o tras un reintento que ya notificó) no lo duplica, pero el
 * reintento que nunca llegó a notificar sí lo hace.
 */
export async function registrarFacturacion(clienteId, values, actor = null) {
  const cliente = store.getClients().find((c) => c.id === clienteId);
  if (!cliente) throw new Error('El cliente ya no existe.');

  const config = configComisiones();
  const existente = store.getComisiones().find((c) => c.clienteId === clienteId);
  let comision;
  if (existente) {
    comision = await actualizarFacturacion(existente.id, values, actor);
  } else {
    const clave = mesVenta(values.fechaFacturacion, config);
    // El punto de racha se calcula por defecto, pero el modal de facturación
    // permite corregirlo a mano (p. ej. una venta que no quedó registrada en
    // su momento) — en ese caso llega ya resuelto en `values.numeroVenta`.
    const numeroVenta = numeroVentaManualValido(values.numeroVenta)
      ? values.numeroVenta
      : numeroVentaPara(store.getComisiones(), {
          vendedor: cliente.createdBy ?? '',
          clave,
        });
    comision = construirComision({
      cliente,
      values,
      config,
      numeroVenta,
      id: uuid(),
      actor,
    });

    await store.setComision(comision);
    // Solo se estampa la marca de facturación. `motorcycles` y `creditScheme`
    // de la tarjeta NO se tocan: `motorcycles` es multivaluado (lo que el
    // cliente andaba viendo) y sobrescribirlo con el modelo vendido perdería
    // datos. La comisión es la autoridad sobre qué se vendió.
    await store.patchClient(clienteId, {
      fechaFacturacion: values.fechaFacturacion,
      comisionId: comision.id,
      updatedAt: now(),
    });
  }

  const yaNotificado = store
    .getNotificaciones()
    .some((n) => n.clienteId === clienteId && n.tipo === TIPOS.FACTURACION);
  if (!yaNotificado) {
    await notificar({
      destinatario: comision.vendedor,
      actor: actor?.username ?? '',
      tipo: TIPOS.FACTURACION,
      mensaje: mensajeFacturacion(
        comision.clienteNombre,
        comision.comisionVendedor,
        fechaPago(comision.fechaFacturacion, config),
      ),
      clienteId,
    });
  }
  return comision;
}

/**
 * Recalcula una comisión ya existente con datos corregidos. Conserva
 * `numeroVenta` salvo que la facturación cambie de mes de venta, en cuyo caso
 * la manda al final del periodo nuevo.
 */
export async function actualizarFacturacion(comisionId, values, actor = null) {
  const previa = store.getComisiones().find((c) => c.id === comisionId);
  if (!previa) throw new Error('La comisión ya no existe.');
  const cliente = store.getClients().find((c) => c.id === previa.clienteId);
  if (!cliente) throw new Error('El cliente ya no existe.');

  const config = configComisiones();
  const claveNueva = mesVenta(values.fechaFacturacion, config);
  const numeroVenta = numeroVentaManualValido(values.numeroVenta)
    ? values.numeroVenta
    : claveNueva === previa.mesVenta
      ? previa.numeroVenta
      : numeroVentaPara(store.getComisiones(), {
          vendedor: previa.vendedor,
          clave: claveNueva,
          excluirId: comisionId,
        });

  // Sin el campo (`undefined`) se conserva la cifra de Dinamo; `null` la quita.
  const comisionDinamo =
    values.comisionDinamo === undefined ? previa.comisionDinamo : values.comisionDinamo;

  const comision = construirComision({
    cliente,
    // Sin base explícita, la edición conserva la base con la que se creó la
    // comisión (las anteriores al cambio de dic 2026 son de monto financiado).
    values: {
      ...values,
      comisionDinamo,
      baseComision: values.baseComision ?? previa.baseComision ?? BASE_MONTO_FINANCIADO,
      // Las comisiones previas al tipo de venta eran todas a crédito.
      tipoVenta: values.tipoVenta ?? previa.tipoVenta ?? TIPO_CREDITO,
    },
    config,
    numeroVenta,
    id: comisionId,
    actor,
  });
  comision.createdAt = previa.createdAt;
  // Corregir moto/esquema/enganche/racha no debe desmarcar un pago ya hecho:
  // `construirComision` arma el objeto desde cero y no conoce este campo.
  comision.pagado = previa.pagado ?? false;
  comision.pagadoAt = previa.pagadoAt ?? null;

  await store.setComision(comision);
  // También estampa `comisionId`: es inofensivo cuando ya estaba puesto (caso
  // normal de editar una facturación existente), y necesario cuando
  // `registrarFacturacion` delega aquí para completar un reintento tras una
  // escritura parcial previa (ver comentario en `registrarFacturacion`).
  await store.patchClient(cliente.id, {
    fechaFacturacion: values.fechaFacturacion,
    comisionId: comision.id,
    updatedAt: now(),
  });
  return comision;
}

/**
 * Marca (o desmarca) el pago de una comisión al vendedor. Puramente
 * informativo para el admin — no toca ningún importe ni la fecha de pago
 * calculada (`fechaPago`), solo registra si ya se entregó.
 */
export async function marcarPagoComision(id, pagado) {
  await store.patchComision(id, { pagado: !!pagado, pagadoAt: pagado ? now() : null });
}

/** Elimina una comisión y limpia la marca de facturación de su tarjeta. */
export async function eliminarComision(id) {
  const comision = store.getComisiones().find((c) => c.id === id);
  await store.deleteComision(id);
  if (!comision) return;
  const cliente = store.getClients().find((c) => c.id === comision.clienteId);
  if (cliente?.comisionId === id) {
    await store.patchClient(cliente.id, {
      comisionId: null,
      fechaFacturacion: null,
      updatedAt: now(),
    });
  }
}

/**
 * Patches que renumeran, por vendedor y en orden de facturación, las
 * comisiones de `lista` que caen en el mes de venta `claveMes`, con los
 * importes que dependen de la racha recalculados. Solo incluye las que
 * cambian de número.
 */
function patchesRenumerar(lista, claveMes) {
  const porVendedor = new Map();
  for (const c of lista) {
    if (c.mesVenta !== claveMes) continue;
    if (!porVendedor.has(c.vendedor)) porVendedor.set(c.vendedor, []);
    porVendedor.get(c.vendedor).push(c);
  }

  const patches = [];
  for (const delVendedor of porVendedor.values()) {
    delVendedor.sort((a, b) => a.fechaFacturacion - b.fechaFacturacion);
    delVendedor.forEach((c, i) => {
      const numeroVenta = i + 1;
      if (c.numeroVenta === numeroVenta) return;
      const recalc = calcularComision({
        ...baseGuardada(c),
        numeroVenta,
        tienePromotor: !!c.promotor,
      });
      patches.push({
        id: c.id,
        patch: {
          numeroVenta,
          nivelRacha: recalc.nivelRacha,
          porcentajeRacha: recalc.porcentajeRacha,
          comisionVendedor: recalc.comisionVendedor,
          comisionPromotor: recalc.comisionPromotor,
          netoAdmin: recalc.netoAdmin,
        },
      });
    });
  }
  return patches;
}

/**
 * Renumera las comisiones de un mes de venta por orden de facturación, por
 * vendedor, y recalcula los importes que dependen de la racha. Acción manual
 * del admin — nunca se dispara sola.
 */
export async function renumerarMes(claveMes) {
  const patches = patchesRenumerar(store.getComisiones(), claveMes);
  await store.patchComisiones(patches);
  return patches.length;
}

/**
 * Guarda la lista de meses de venta (inicio/fin de cada racha) y reacomoda las
 * ventas ya facturadas que, con los rangos nuevos, pertenecen a otro mes: les
 * reescribe `mesVenta` y renumera la racha de cada mes afectado (el que dejan
 * y el que las recibe). Los meses que no ganan ni pierden ventas no se tocan,
 * así que registrar un mes a futuro no mueve nada.
 * Devuelve cuántas ventas cambiaron de mes.
 */
export async function guardarPeriodosVenta(periodos) {
  await store.setConfig({ periodosVenta: periodos });
  // Se arma la config a mano: el espejo de `store.getConfig()` puede no haber
  // recibido todavía la escritura de arriba.
  const config = { ...configComisiones(), periodosVenta: periodos };

  const comisiones = store.getComisiones();
  const cambios = cambiosDeMesVenta(comisiones, config);
  if (cambios.length === 0) return 0;

  const nuevoMes = new Map(cambios.map((c) => [c.id, c.a]));
  const afectados = new Set(cambios.flatMap((c) => [c.de, c.a]));
  const reacomodadas = comisiones.map((c) =>
    nuevoMes.has(c.id) ? { ...c, mesVenta: nuevoMes.get(c.id) } : c,
  );

  const porId = new Map(cambios.map((c) => [c.id, { mesVenta: c.a }]));
  for (const clave of afectados) {
    for (const { id, patch } of patchesRenumerar(reacomodadas, clave)) {
      porId.set(id, { ...(porId.get(id) ?? {}), ...patch });
    }
  }
  await store.patchComisiones([...porId].map(([id, patch]) => ({ id, patch })));
  return cambios.length;
}

// ---------------------------------------------------------------------------
// Cotizaciones — log de solo-apéndice, para contar por vendedor en el ADMIN.
// ---------------------------------------------------------------------------

export async function registrarCotizacion(values, actor = null) {
  const record = {
    id: uuid(),
    createdAt: now(),
    createdBy: actor?.username ?? '',
    moto: values.moto ?? '',
    esquemaId: values.esquemaId ?? '',
    precioEfectivo: values.precioEfectivo ?? 0,
    enganchePct: values.enganchePct ?? 0,
    plazo: values.plazo ?? 0,
    parcialidad: values.parcialidad ?? 0,
  };
  await store.setCotizacion(record);
  return record;
}

// ---------------------------------------------------------------------------
// Disponibilidad de motos — un estado por modelo del catálogo.
// ---------------------------------------------------------------------------

/** Cambia el estado de disponibilidad de una moto del catálogo. */
export async function cambiarDisponibilidad(nombreMoto, estado, actor = null) {
  if (!motoPorNombre(nombreMoto)) {
    throw new Error(`La moto "${nombreMoto}" no está en el catálogo.`);
  }
  if (!esEstadoValido(estado)) throw new Error(`Estado de disponibilidad inválido: ${estado}`);
  await store.setDisponibilidadMoto(nombreMoto, {
    estado,
    updatedAt: now(),
    updatedBy: actor?.username ?? '',
  });
}

/** Versión del formato de respaldo. v3 agrega el dinero (solo para admin). */
export const BACKUP_VERSION = 3;

/**
 * Respaldo JSON. Cualquier rol exporta clientes y citas (compatible con los
 * respaldos de Marga v1/v2). Comisiones, su configuración y cotizaciones van
 * SOLO cuando exporta un admin: exportarlas para cualquier rol convertiría el
 * botón de respaldo en otra vía para sacar la nómina.
 */
export async function exportAll(role) {
  const data = {
    app: 'marga',
    version: BACKUP_VERSION,
    exportedAt: now(),
    clients: store.getClients(),
    citas: store.getCitas(),
    disponibilidad: store.getDisponibilidad(),
  };
  if (isAdmin(role)) {
    data.comisiones = store.getComisiones();
    data.configComisiones = store.getConfig() ?? {};
    data.cotizaciones = store.getCotizaciones();
  }
  return data;
}

/**
 * Restore from a backup object. mode 'replace' wipes the collection first;
 * mode 'merge' upserts by id. Returns the number of imported records.
 */
export async function importAll(data, mode = 'merge') {
  if (!data || !Array.isArray(data.clients)) {
    throw new Error('Archivo de respaldo inválido: falta el arreglo "clients".');
  }
  // v1 backups lack the newer fields; fill them so Firestore docs stay uniform.
  const records = data.clients.map((c) => ({
    createdBy: '',
    fechaCancelacion: null,
    prospectTeamSeller: '',
    promotorEncargado: '',
    fechaFacturacion: null,
    comisionId: null,
    ...c,
  }));
  if (mode === 'replace') await store.clearClients();
  await store.bulkSetClients(records);
  // Older backups (v1) have no citas array; restore it when present.
  if (Array.isArray(data.citas) && data.citas.length) {
    await store.bulkSetCitas(data.citas);
  }
  // v3 (exportado por un admin): el dinero. Los respaldos v1/v2 no lo traen y
  // entonces no se toca lo que ya hay. Se restaura por id (upsert), también en
  // modo 'replace': ese modo solo vacía la colección de clientes.
  if (Array.isArray(data.comisiones)) {
    for (const c of data.comisiones) if (c?.id) await store.setComision(c);
  }
  if (Array.isArray(data.cotizaciones)) {
    for (const c of data.cotizaciones) if (c?.id) await store.setCotizacion(c);
  }
  if (data.configComisiones && typeof data.configComisiones === 'object') {
    await store.setConfig(data.configComisiones);
  }
  if (data.disponibilidad && typeof data.disponibilidad === 'object') {
    for (const [nombre, registro] of Object.entries(data.disponibilidad)) {
      if (registro && esEstadoValido(registro.estado)) {
        await store.setDisponibilidadMoto(nombre, registro);
      }
    }
  }
  return records.length;
}
