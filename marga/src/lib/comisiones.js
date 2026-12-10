// Reglas de comisión de Marga 2.0. Puro y determinista: recibe números y
// configuración, devuelve números. No toca React, el store ni Date.now().
//
// Fórmula, de arriba hacia abajo:
//   comisionTotal    = según la base vigente (config.baseComision):
//                      · 'precioLista' (default desde dic 2026):
//                        (precio de lista + servicio si va incluido) × tasa del
//                        tipo de venta (4 % crédito convencional; 3 % Motoxpress,
//                        contado y MSI), sin importar enganche ni parcialidades
//                      · 'montoFinanciado' (esquema anterior):
//                        montoFinanciado × (0.03 motoxpress | 0.04 resto)
//                      o la cifra de Dinamo capturada al facturar
//   comisionVendedor = comisionTotal × racha(numeroVenta) × 0.9575
//   comisionPromotor = comisionTotal × 0.10 × 0.9575, o 0 si nadie está asignado
//   netoAdmin        = comisionTotal − comisionVendedor − comisionPromotor
//
// El 4.25% NO se descuenta de la comisión total (esa cifra es la que se
// reparte): se descuenta de cada pago individual a vendedor y promotor. El
// neto admin sale de restarle a la comisión total esos dos pagos ya con su
// propio descuento aplicado, así que absorbe el 4.25% que no se les entregó.

const DAY = 86_400_000;

/** Factor que deja neto del 4.25% el pago individual de vendedor y promotor. */
export const DESCUENTO = 0.9575;

/** Porcentaje de la comisión total que se lleva el vendedor, por nivel. */
export const NIVELES_RACHA = [0.15, 0.2, 0.25, 0.3, 0.35];

/** Porcentaje fijo del promotor sobre la comisión total. */
export const TASA_PROMOTOR = 0.1;

/** Nombre mostrado cuando un proceso no tiene promotor encargado. */
export const PROMOTOR_DEFAULT = 'Braulio Acosta';

/** Bases posibles para calcular la comisión total. */
export const BASE_PRECIO_LISTA = 'precioLista';
export const BASE_MONTO_FINANCIADO = 'montoFinanciado';

/** Tasa sobre precio de lista de una venta a crédito convencional. */
export const TASA_PRECIO_LISTA_DEFAULT = 0.04;

/** Tipos de venta, con la misma etiqueta que guarda la tarjeta (`saleType`). */
export const TIPO_CREDITO = 'Crédito';
export const TIPO_CONTADO = 'Contado';
export const TIPO_MSI = 'MSI';
export const TIPOS_VENTA = [TIPO_CREDITO, TIPO_CONTADO, TIPO_MSI];

/**
 * Tasas sobre precio de lista por categoría de venta (editables en Reglas de
 * comisiones): crédito convencional 4 %; Motoxpress, contado y MSI 3 %.
 */
export const TASAS_PRECIO_LISTA_DEFAULT = {
  convencional: 0.04,
  motoxpress: 0.03,
  contado: 0.03,
  msi: 0.03,
};

/** Etiquetas de cada categoría de tasa, en el orden en que se muestran. */
export const CATEGORIAS_TASA = [
  { clave: 'convencional', etiqueta: 'Crédito convencional' },
  { clave: 'motoxpress', etiqueta: 'Motoxpress' },
  { clave: 'contado', etiqueta: 'Contado' },
  { clave: 'msi', etiqueta: 'MSI' },
];

export const CONFIG_DEFAULT = {
  baseComision: BASE_PRECIO_LISTA, // 'precioLista' | 'montoFinanciado'
  tasasPrecioLista: TASAS_PRECIO_LISTA_DEFAULT, // fracciones: 0.04 = 4 %
  diaInicioMes: 1, // 1..28 — regla de respaldo para días sin mes de venta registrado
  periodosVenta: [], // [{ id, clave: 'YYYY-MM', inicio, fin }] — meses de venta explícitos
  diaCorte: 1, // 1 = lunes … 7 = domingo (ISO)
  diaPago: 5, // 5 = viernes
  notaVendedores: '',
  excepciones: [], // [{ id, desde, hasta, fechaPago, nota }]
};

/** 3% para cualquier variante de motoxpress, 4% para el resto. */
export function tasaPara(esquemaId) {
  return String(esquemaId).startsWith('motoxpress') ? 0.03 : 0.04;
}

/** Nivel de racha 1..5, con tope en 5. */
export function nivelRacha(numeroVenta) {
  return Math.min(Math.max(numeroVenta, 1), NIVELES_RACHA.length);
}

export function porcentajeRacha(numeroVenta) {
  return NIVELES_RACHA[nivelRacha(numeroVenta) - 1];
}

/** Base vigente de la config; cualquier valor desconocido cae en precio de lista. */
export function baseComisionDe(config = CONFIG_DEFAULT) {
  return config?.baseComision === BASE_MONTO_FINANCIADO ? BASE_MONTO_FINANCIADO : BASE_PRECIO_LISTA;
}

/**
 * Tipo de venta normalizado ('Crédito' | 'Contado' | 'MSI'). Vacío o
 * desconocido cuenta como crédito, que es como se facturaba antes.
 */
export function normalizarTipoVenta(valor) {
  const v = String(valor ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();
  if (v === 'contado') return TIPO_CONTADO;
  if (v === 'msi') return TIPO_MSI;
  return TIPO_CREDITO;
}

/** Categoría de tasa de una venta: contado, msi, motoxpress o convencional. */
export function categoriaTasa(tipoVenta, esquemaId) {
  const tipo = normalizarTipoVenta(tipoVenta);
  if (tipo === TIPO_CONTADO) return 'contado';
  if (tipo === TIPO_MSI) return 'msi';
  return String(esquemaId ?? '').startsWith('motoxpress') ? 'motoxpress' : 'convencional';
}

/** Tasas sobre precio de lista de la config, cada una validada (0 < t < 1). */
export function tasasPrecioListaDe(config = CONFIG_DEFAULT) {
  const guardadas = config?.tasasPrecioLista ?? {};
  return Object.fromEntries(
    Object.entries(TASAS_PRECIO_LISTA_DEFAULT).map(([clave, def]) => {
      const t = Number(guardadas[clave]);
      return [clave, Number.isFinite(t) && t > 0 && t < 1 ? t : def];
    }),
  );
}

/** Tasa sobre precio de lista que le toca a una venta según su tipo y esquema. */
export function tasaPrecioListaPara(config, tipoVenta, esquemaId) {
  return tasasPrecioListaDe(config)[categoriaTasa(tipoVenta, esquemaId)];
}

/**
 * Monto sobre el que se calcula la comisión con base 'precioLista': el precio
 * de lista de la moto más el de su servicio preventivo cuando va incluido.
 * Ambos a lista: sin el descuento de una promoción vigente.
 */
export function montoPrecioLista(moto, incluyeServicio = false) {
  if (!moto) return 0;
  return (moto.precioLista ?? moto.precio) + (incluyeServicio ? moto.servicio ?? 0 : 0);
}

/**
 * Desglose completo de una comisión. `comisionDinamo` es la comisión total que
 * marca el sistema de Dinamo: si viene, manda sobre base × tasa.
 *
 * `base` decide de dónde sale la comisión total:
 * - 'precioLista': `montoBase` (precio de lista + servicio) × `tasaLista`. El
 *   esquema, el enganche y el monto financiado no intervienen.
 * - 'montoFinanciado' (o sin `base`, como las comisiones viejas):
 *   `montoFinanciado` × tasa del esquema.
 */
export function calcularComision({
  montoFinanciado,
  esquemaId,
  numeroVenta,
  tienePromotor,
  comisionDinamo = null,
  base = BASE_MONTO_FINANCIADO,
  montoBase = 0,
  tasaLista = TASA_PRECIO_LISTA_DEFAULT,
}) {
  const porLista = base === BASE_PRECIO_LISTA;
  const tasa = porLista ? tasaLista : tasaPara(esquemaId);
  const monto = porLista ? montoBase : montoFinanciado;
  const comisionTotal = comisionDinamo > 0 ? comisionDinamo : (monto ?? 0) * tasa;
  const nivel = nivelRacha(numeroVenta);
  const pct = NIVELES_RACHA[nivel - 1];
  const comisionVendedor = comisionTotal * pct * DESCUENTO;
  const comisionPromotor = tienePromotor ? comisionTotal * TASA_PROMOTOR * DESCUENTO : 0;

  return {
    base: porLista ? BASE_PRECIO_LISTA : BASE_MONTO_FINANCIADO,
    montoBase: monto ?? 0,
    tasa,
    comisionTotal,
    nivelRacha: nivel,
    porcentajeRacha: pct,
    comisionVendedor,
    comisionPromotor,
    netoAdmin: comisionTotal - comisionVendedor - comisionPromotor,
  };
}

/**
 * Parámetros de `calcularComision` que salen de una comisión ya guardada, para
 * recalcularla (cambio de promotor, renumerar) con la misma base con la que se
 * creó. Las comisiones anteriores al cambio no traen `baseComision`: son de
 * monto financiado.
 */
export function baseGuardada(c) {
  const porLista = c?.baseComision === BASE_PRECIO_LISTA;
  return {
    montoFinanciado: c?.montoFinanciado ?? 0,
    esquemaId: c?.esquemaId,
    comisionDinamo: c?.comisionDinamo ?? null,
    base: porLista ? BASE_PRECIO_LISTA : BASE_MONTO_FINANCIADO,
    montoBase: porLista ? c.montoBase ?? 0 : 0,
    tasaLista: porLista ? c.tasa : TASA_PRECIO_LISTA_DEFAULT,
  };
}

/**
 * Monto y etiqueta de la base sobre la que se calculó una comisión guardada,
 * para mostrarla en tablas: precio de lista (+ servicio) o monto financiado.
 */
export function baseMostrada(c) {
  return c?.baseComision === BASE_PRECIO_LISTA
    ? { monto: c.montoBase ?? 0, etiqueta: 'Precio de lista' }
    : { monto: c?.montoFinanciado ?? 0, etiqueta: 'Financiado' };
}

/** Medianoche local del día que contiene `ts`. */
function startOfDay(ts) {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Día de la semana ISO: 1 = lunes … 7 = domingo. */
function isoDow(ts) {
  return ((new Date(ts).getDay() + 6) % 7) + 1;
}

/** Medianoche del lunes de la semana que contiene `ts`. */
function startOfWeek(ts) {
  return startOfDay(ts) - (isoDow(ts) - 1) * DAY;
}

/** Dos dígitos con cero a la izquierda. */
const pad2 = (n) => String(n).padStart(2, '0');

/** Clave `YYYY-MM` válida (mes 01..12). */
const esClaveMes = (v) => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** Corre una clave `YYYY-MM` `delta` meses (±). */
export function sumarMes(clave, delta) {
  const [y, m] = clave.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/** "Octubre 2026" a partir de `2026-10`. */
export function etiquetaMes(clave) {
  if (!esClaveMes(clave)) return String(clave ?? '');
  const [y, m] = clave.split('-').map(Number);
  const mes = new Date(y, m - 1, 1).toLocaleDateString('es-MX', { month: 'long' });
  return `${mes.charAt(0).toUpperCase()}${mes.slice(1)} ${y}`;
}

/**
 * Meses de venta registrados por el admin que se pueden usar: clave válida,
 * fechas numéricas y fin no anterior al inicio. Ordenados por inicio.
 */
export function periodosVenta(config = CONFIG_DEFAULT) {
  const lista = Array.isArray(config?.periodosVenta) ? config.periodosVenta : [];
  return lista
    .filter(
      (p) =>
        p &&
        esClaveMes(p.clave) &&
        esFecha(p.inicio) &&
        esFecha(p.fin) &&
        startOfDay(p.fin) >= startOfDay(p.inicio),
    )
    .sort((a, b) => a.inicio - b.inicio);
}

/** El mes de venta registrado que cubre el día de `ts` (fin inclusivo), o null. */
export function periodoVentaPara(ts, config = CONFIG_DEFAULT) {
  const dia = startOfDay(ts);
  return (
    periodosVenta(config).find(
      (p) => dia >= startOfDay(p.inicio) && dia <= startOfDay(p.fin),
    ) ?? null
  );
}

/** El mes de venta registrado con esa clave, o null. */
export function periodoPorClave(clave, config = CONFIG_DEFAULT) {
  return periodosVenta(config).find((p) => p.clave === clave) ?? null;
}

/** Regla de respaldo: el periodo arranca el día `diaInicioMes` de cada mes. */
function mesVentaPorDia(ts, config) {
  const inicio = config.diaInicioMes ?? 1;
  const d = new Date(ts);
  let year = d.getFullYear();
  let month = d.getMonth(); // 0-based
  if (d.getDate() < inicio) {
    month -= 1;
    if (month < 0) {
      month = 11;
      year -= 1;
    }
  }
  return `${year}-${pad2(month + 1)}`;
}

/**
 * Clave `YYYY-MM` del "mes de venta" que contiene `ts`. Define la duración de
 * la racha: todas las ventas de un vendedor con la misma clave suman a la
 * misma racha.
 *
 * 1. Si el admin registró un mes de venta cuyo rango (inicio–fin, días
 *    completos) cubre el día, manda su clave.
 * 2. Si no, la regla por día: el periodo arranca el día `diaInicioMes`. Con 26,
 *    una venta del 20 de septiembre pertenece al periodo que abrió el 26 de
 *    agosto → '2026-08'.
 *    Si esa clave ya la ocupa un mes registrado (cuyo rango no cubre el día),
 *    se recorre al mes siguiente —o al anterior, si el día cae antes de ese
 *    rango— hasta dar con una libre: un día fuera del rango de octubre no
 *    debe sumar a la racha de octubre.
 */
export function mesVenta(ts, config = CONFIG_DEFAULT) {
  const cubre = periodoVentaPara(ts, config);
  if (cubre) return cubre.clave;

  let clave = mesVentaPorDia(ts, config);
  const periodos = periodosVenta(config);
  const ocupante = periodos.find((p) => p.clave === clave);
  if (!ocupante) return clave;

  const paso = startOfDay(ts) > startOfDay(ocupante.fin) ? 1 : -1;
  const ocupadas = new Set(periodos.map((p) => p.clave));
  while (ocupadas.has(clave)) clave = sumarMes(clave, paso);
  return clave;
}

/**
 * Comisiones cuyo `mesVenta` guardado ya no coincide con el que les toca con
 * `config` (p. ej. tras registrar o editar un mes de venta).
 * Devuelve [{ id, de, a }].
 */
export function cambiosDeMesVenta(comisiones, config = CONFIG_DEFAULT) {
  const lista = Array.isArray(comisiones) ? comisiones : [];
  const cambios = [];
  for (const c of lista) {
    if (!esFecha(c?.fechaFacturacion)) continue;
    const a = mesVenta(c.fechaFacturacion, config);
    if (a !== c.mesVenta) cambios.push({ id: c.id, de: c.mesVenta, a });
  }
  return cambios;
}

/** Timestamp utilizable: número finito (no null, string, NaN ni Infinity). */
const esFecha = (v) => typeof v === 'number' && Number.isFinite(v);

/** Día ISO de la semana válido: entero de 1 (lunes) a 7 (domingo). */
const esDiaSemana = (v) => Number.isInteger(v) && v >= 1 && v <= 7;

/**
 * La excepción que cubre `ts`, o null. `hasta` se toma como día completo.
 * Se ignora cualquier excepción con `desde`, `hasta` o `fechaPago` que no sea
 * un número finito: `startOfDay(null)` es 1970, así que una excepción con
 * `desde: null` cubriría todo el histórico.
 */
function excepcionPara(ts, config) {
  const dia = startOfDay(ts);
  const lista = Array.isArray(config.excepciones) ? config.excepciones : [];
  return (
    lista.find(
      (e) =>
        e &&
        esFecha(e.desde) &&
        esFecha(e.hasta) &&
        esFecha(e.fechaPago) &&
        dia >= startOfDay(e.desde) &&
        dia <= startOfDay(e.hasta),
    ) ?? null
  );
}

/**
 * Fecha en que se paga una venta facturada en `ts`.
 * 1. Si una excepción cubre el día, manda su `fechaPago`.
 * 2. Si no: facturar en o antes del día de corte se paga el día de pago de esa
 *    misma semana; después del corte se recorre a la semana siguiente.
 * Cuando el día de pago no va después del día de corte, se corre una semana
 * más, porque no se puede pagar antes de cerrar.
 */
export function fechaPago(ts, config = CONFIG_DEFAULT) {
  const excepcion = excepcionPara(ts, config);
  if (excepcion) return startOfDay(excepcion.fechaPago);

  // Fuera de 1..7 (0, 8, '1', null, 2.5…) se usa el default.
  const diaCorte = esDiaSemana(config.diaCorte) ? config.diaCorte : CONFIG_DEFAULT.diaCorte;
  const diaPago = esDiaSemana(config.diaPago) ? config.diaPago : CONFIG_DEFAULT.diaPago;

  let semana = startOfWeek(ts);
  if (isoDow(ts) > diaCorte) semana += 7 * DAY;
  if (diaPago <= diaCorte) semana += 7 * DAY;

  return semana + (diaPago - 1) * DAY;
}

/**
 * Número de venta (posición en la racha) que le toca a una comisión nueva o
 * movida de mes: las comisiones que ya lleva `vendedor` en el mes de venta
 * `clave`, más uno. `excluirId` deja fuera la propia comisión cuando se edita,
 * para que no se cuente a sí misma. Fuente única para db.js, el modal de
 * facturación y la racha del panel de Comisiones.
 */
export function numeroVentaPara(comisiones, { vendedor, clave, excluirId = null }) {
  const lista = Array.isArray(comisiones) ? comisiones : [];
  const previas = lista.filter(
    (c) =>
      c.vendedor === vendedor && c.mesVenta === clave && (excluirId == null || c.id !== excluirId),
  );
  return previas.length + 1;
}

/**
 * Agrupa comisiones (con su `fechaPagoTs` ya derivada) por fecha de pago, en el
 * orden en que se consultan: primero los pagos pendientes, del más cercano al
 * más lejano, y después los ya pasados, del más reciente al más viejo. Solo el
 * primer pago pendiente (el de hoy cuenta como pendiente) lleva `proximo`.
 * Devuelve [{ ts, filas, proximo }].
 */
export function agruparPorPago(comisiones, ahora) {
  const hoy = startOfDay(ahora);
  const porFecha = new Map();
  for (const c of comisiones) {
    if (!porFecha.has(c.fechaPagoTs)) porFecha.set(c.fechaPagoTs, []);
    porFecha.get(c.fechaPagoTs).push(c);
  }
  const fechas = [...porFecha.keys()];
  const pendientes = fechas.filter((ts) => ts >= hoy).sort((a, b) => a - b);
  const pasados = fechas.filter((ts) => ts < hoy).sort((a, b) => b - a);
  return [...pendientes, ...pasados].map((ts, i) => ({
    ts,
    filas: porFecha.get(ts),
    proximo: i === 0 && ts >= hoy,
  }));
}

/** Valor del selector de mes que muestra todo, sin filtrar por mes de venta. */
export const TODO_EL_HISTORICO = 'todo';

/**
 * Meses de venta que ofrece el selector: los que tienen al menos un registro,
 * más el mes en curso aunque todavía esté vacío, del más reciente al más viejo.
 */
export function mesesDisponibles(claves, claveHoy) {
  const set = new Set((claves ?? []).filter(esClaveMes));
  if (esClaveMes(claveHoy)) set.add(claveHoy);
  return [...set].sort((a, b) => b.localeCompare(a));
}

/**
 * Lo que se le paga a un promotor en las comisiones dadas (su 10 % de cada
 * comisión total, ya con el 4.25 %). `promotor` vacío = sin promotor asignado.
 */
export function totalPromotor(comisiones, promotor) {
  return (comisiones ?? [])
    .filter((c) => (c.promotor ?? '') === (promotor ?? ''))
    .reduce((a, c) => a + (c.comisionPromotor ?? 0), 0);
}
