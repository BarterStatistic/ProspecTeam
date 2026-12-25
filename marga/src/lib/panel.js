// Cálculos de las gráficas del Panel ADMIN. Funciones puras: sin React ni base.
import { AUTO_TRANSITIONS, BOARD_COLUMNS } from './constants.js';
import { asistenciaDe, confirmacionDe, esDeAlex } from './citas.js';
import { fullName, llegadaAColumna } from './clients.js';
import { mesVenta, periodoPorClave, sumarMes } from './comisiones.js';
import { ETAPAS, estadoEtapa, lecturaTarjeta } from './dinamo.js';
import { inRange, UNASSIGNED_KEY } from './analytics.js';

const DAY = 86_400_000;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Días en una etapa a partir de los cuales conviene revisar (sin límite = no aplica). */
export const DIAS_LIMITE = { prospectos: 2, procesos: 7 };
/** Hasta dónde llega la gráfica de días; lo más viejo se junta en la última posición. */
export const DIAS_TOPE = { prospectos: 14, procesos: 30 };

const quiere = (sellers) => {
  const s = new Set(sellers);
  return (c) => s.size === 0 || s.has(c.createdBy || UNASSIGNED_KEY);
};

/** Límites del mes de venta `clave`: los que registró el admin o el mes de calendario. */
export function rangoDeMes(clave, config) {
  const p = periodoPorClave(clave, config);
  if (p) return { from: p.inicio, to: p.fin + DAY - 1 };
  const [y, m] = clave.split('-').map(Number);
  return { from: new Date(y, m - 1, 1).getTime(), to: new Date(y, m, 1).getTime() - 1 };
}

/** El mes de venta que ocupa justo ese rango (el fin puede venir cortado en hoy), o null. */
function mesExacto(from, to, config, now) {
  const clave = mesVenta(from, config);
  const r = rangoDeMes(clave, config);
  return r.from === from && (r.to === to || (to < r.to && now <= r.to && to >= now - DAY)) ? clave : null;
}

/**
 * El periodo elegido junto a los anteriores de su mismo tamaño, del más viejo
 * al más nuevo: [{ clave, from, to, etiqueta, nombre, actual, enCurso }].
 * Un mes se compara con meses; una semana, con semanas; hoy, con días. En
 * rangos de varios meses son sus últimos `n` meses y todos cuentan.
 */
export function periodosComparables({ from, to, config, now = Date.now(), n = 6 }) {
  const mes = mesExacto(from, to, config, now);
  const actual = mesVenta(now, config);
  const deMes = (clave, act) => {
    const [y, m] = clave.split('-').map(Number);
    return { clave, ...rangoDeMes(clave, config), etiqueta: MESES[m - 1], nombre: `${MESES_LARGOS[m - 1]} ${y}`, corto: MESES_LARGOS[m - 1], frase: `en ${MESES_LARGOS[m - 1]}`, actual: act, enCurso: clave === actual };
  };
  if (mes) {
    // La serie termina en el mes en curso para que elegir otro no la recorra.
    let fin = actual;
    while (sumarMes(mes, n - 1) < fin) fin = sumarMes(fin, -1);
    if (mes > fin) fin = mes;
    return Array.from({ length: n }, (_, i) => sumarMes(fin, i - n + 1)).map((k) => deMes(k, k === mes));
  }
  const dias = Math.round((to - from + 1) / DAY);
  if (dias > 45) {
    const out = [];
    for (let k = mesVenta(to, config); k >= mesVenta(from, config) && out.length < n; k = sumarMes(k, -1)) out.unshift(deMes(k, true));
    return out;
  }
  const cuantos = dias === 1 ? 7 : n;
  return Array.from({ length: cuantos }, (_, i) => {
    const atras = (cuantos - 1 - i) * dias;
    const ini = new Date(from);
    const f = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() - atras).getTime();
    const t = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() - atras + dias).getTime() - 1;
    const d = new Date(f);
    const u = new Date(t);
    const dia = `${d.getDate()} ${MESES[d.getMonth()]}`;
    const tramo = dias === 1 ? dia : `${dia} al ${u.getDate()} ${MESES[u.getMonth()]}`;
    // «7 días» termina hoy y ya está completo; «Esta semana» llega al domingo y no.
    const hoyFin = new Date(now).setHours(23, 59, 59, 999);
    return {
      clave: String(f), from: f, to: t, etiqueta: dia, nombre: tramo, corto: tramo, frase: dias === 1 ? `el ${dia}` : `del ${tramo}`,
      actual: atras === 0, enCurso: f <= now && (dias === 1 ? t >= now : t > hoyFin),
    };
  });
}

/**
 * «3 más que en noviembre»: diferencia en clientes, no en porcentaje (con pocos
 * datos engaña). Un periodo que no ha terminado no se resta contra uno completo.
 */
export function diferencia(actual, previo) {
  if (!previo) return '';
  if (actual.enCurso) return `En curso. ${previo.corto.replace(/^\p{L}/u, (c) => c.toUpperCase())}: ${previo.valor}`;
  const d = actual.valor - previo.valor;
  if (d === 0) return `Igual que ${previo.frase}`;
  return `${Math.abs(d)} ${d > 0 ? 'más' : 'menos'} que ${previo.frase}`;
}

/**
 * Cuánto lleva cada cliente en su etapa de hoy. Usa `llegoAColumna`, que Marga
 * ya guarda cada vez que alguien (persona, Alex o Dinamo) mueve la tarjeta.
 * → [{ section, id, label, limite, pasados, clientes: [{ client, dias, pasado }] }]
 */
export function tiempoEnEtapa(clients, sellers = [], now = Date.now()) {
  const incluye = quiere(sellers);
  return ['procesos', 'prospectos'].flatMap((section) =>
    BOARD_COLUMNS[section]
      .filter((col) => !AUTO_TRANSITIONS[`${section}:${col.id}`])
      .map((col) => {
        // «No cumple requisitos» no espera respuesta de nadie: no tiene límite.
        const limite = col.id.includes('no_cumple') ? null : DIAS_LIMITE[section];
        const clientes = clients
          .filter((c) => c.section === section && c.stage === col.id && incluye(c))
          .map((client) => {
            const dias = Math.max(0, Math.floor((now - llegadaAColumna(client)) / DAY));
            return { client, dias, pasado: limite != null && dias >= limite };
          })
          .sort((a, b) => b.dias - a.dias);
        return { section, id: col.id, label: col.label, limite, pasados: clientes.filter((c) => c.pasado).length, clientes };
      }),
  );
}

/** Los de Procesos que ya pasaron el límite, con lo que Dinamo pide si se sabe. */
export function detenidos(filas, dinamoPorFolio = {}, max = 5) {
  return filas
    .filter((f) => f.section === 'procesos')
    .flatMap((f) => f.clientes.filter((c) => c.pasado).map((c) => ({ ...c, etapa: f.label })))
    .sort((a, b) => b.dias - a.dias)
    .slice(0, max)
    .map((x) => {
      const credito = dinamoPorFolio[String(x.client.folioDinamo ?? '')];
      const l = credito ? lecturaTarjeta(credito) : null;
      const p = l?.pendientes[0];
      return { ...x, nombre: fullName(x.client) || 'Sin nombre', motivo: l ? [l.titulo, p?.que ?? (p?.fecha ? p.nota : null)].filter(Boolean).join(': ') : '', estado: l?.estado ?? null };
    });
}

const ORDEN_CELDA = ['rechazado', 'correccion', 'proceso', 'ok', 'vacio'];

/** Por cada una de las 7 etapas de Dinamo, en qué quedó cada crédito leído. */
export function creditosPorEtapa(creditos) {
  return ETAPAS.map((etapa) => {
    const celdas = creditos
      .map((c) => ({ folio: c.folio, cliente: c.cliente, estado: estadoEtapa(c.etapas?.[etapa]) }))
      .sort((a, b) => ORDEN_CELDA.indexOf(a.estado) - ORDEN_CELDA.indexOf(b.estado));
    const de = (e) => celdas.filter((c) => c.estado === e).length;
    return { etapa, celdas, rechazados: de('rechazado'), corregir: de('correccion') };
  });
}

/** Citas del periodo: cuántas fueron, cuántas no y cuántas nadie registró. */
export function resultadoCitas(citas, from, to, sellers = [], now = Date.now()) {
  const incluye = quiere(sellers);
  const r = { total: 0, asistio: 0, noAsistio: 0, sinRegistrar: 0, porVenir: 0, alex: 0, confirmadas: 0 };
  for (const c of citas) {
    if (!incluye(c) || !inRange(c.fechaCita, from, to)) continue;
    r.total++;
    if (esDeAlex(c)) r.alex++;
    if (confirmacionDe(c) === 'confirmada') r.confirmadas++;
    const a = asistenciaDe(c);
    if (a === 'asistio') r.asistio++;
    else if (a === 'no_asistio') r.noAsistio++;
    else if (c.fechaCita > now) r.porVenir++;
    else r.sinRegistrar++;
  }
  return r;
}

/** Motivos para elegir al cancelar. Salen de lo que ya se escribe en las notas. */
export const MOTIVOS_CANCELACION = [
  ['verificacion', 'Verificación o referencias'],
  ['sin_interes', 'Ya no le interesa'],
  ['no_contesta', 'Dejó de contestar'],
  ['documentos', 'Ingresos o documentos'],
  ['buro', 'Buró'],
  ['enganche', 'Enganche o precio'],
  ['otro_lado', 'Compró en otro lado'],
  ['otro', 'Otro'],
];

/** Cancelados del periodo por motivo, del más común al menos; al final los que no lo tienen. */
export function motivosCancelacion(clients, from, to, sellers = []) {
  const incluye = quiere(sellers);
  const lista = clients.filter((c) => c.section === 'cancelados' && incluye(c) && inRange(c.fechaCancelacion ?? c.updatedAt, from, to));
  const filas = MOTIVOS_CANCELACION.map(([id, label]) => ({ id, label, value: lista.filter((c) => c.motivoCancelacion === id).length }))
    .filter((f) => f.value)
    .sort((a, b) => b.value - a.value);
  const sin = lista.filter((c) => !MOTIVOS_CANCELACION.some(([id]) => id === c.motivoCancelacion)).length;
  return sin ? [...filas, { id: 'sin', label: 'Sin motivo elegido', value: sin }] : filas;
}
