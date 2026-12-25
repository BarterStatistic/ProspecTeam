// Créditos de la bandeja de Dinamo dentro de Marga (pestaña Procesos): cómo
// se interpreta cada uno. Sin React, para probarlo con Vitest. Viene de la web
// de bandeja-dinamo (src/lib/creditos.js), que se retira.
//
// El status real del credito no viene como texto: Dinamo marca cada etapa
// (Captura, DOC, BNC, VF, CC, EC, Aut) con un iconito. La leyenda de la propia
// bandeja de Dinamo dice que significa cada uno:
//   ok.gif        -> Autorizado (etapa cumplida)
//   p.gif         -> En Proceso
//   na.gif        -> Corrigiendo Informacion (hay que corregir algo)
//   cancelado.gif -> Rechazado
// (rechazado.png NO es un estado: es el boton «Rechazar» de su propia columna.)
//
// Con eso, el status general del credito es uno de cuatro, por prioridad:
// rechazado > autorizado > correccion > proceso.

export const ETAPAS = ['Captura', 'DOC', 'BNC', 'VF', 'CC', 'EC', 'Aut'];

export const ETAPA_NOMBRE = {
  Captura: 'Captura',
  DOC: 'Documentos',
  BNC: 'Buró (BNC)',
  VF: 'Verificación física',
  CC: 'Call center',
  EC: 'Evaluación de crédito',
  Aut: 'Autorización',
};

/** Los cuatro estados de un credito, en el orden en que conviene atenderlos. */
export const ESTADOS = {
  correccion: { nombre: 'Corrección', plural: 'En corrección', ayuda: 'Dinamo pide corregir información' },
  rechazado: { nombre: 'Rechazado', plural: 'Rechazados', ayuda: 'Solicitud rechazada' },
  proceso: { nombre: 'En proceso', plural: 'En proceso', ayuda: 'Avanzando, sin pendientes tuyos' },
  autorizado: { nombre: 'Autorizado', plural: 'Autorizados', ayuda: 'Crédito autorizado' },
};

export const ORDEN_ESTADOS = Object.keys(ESTADOS);

/** Estado de UNA etapa: ok | proceso | correccion | rechazado | vacio. */
export function estadoEtapa(etapa) {
  if (!etapa) return 'vacio';
  const icono = String(etapa.icono ?? '').toLowerCase();
  const alt = String(etapa.alt ?? '').toLowerCase();
  if (icono === 'ok' || icono === 'okx') return 'ok';
  if (icono === 'na' || alt.startsWith('corrig')) return 'correccion';
  if (icono.includes('cancel') || icono.includes('recha') || alt.startsWith('rechaz')) return 'rechazado';
  if (icono.includes('ok')) return 'ok';
  return 'proceso';
}

/** Como se ve cada estado de etapa (para la leyenda y los tooltips). */
export const ESTADO_ETAPA_NOMBRE = {
  ok: 'Autorizada',
  proceso: 'En proceso',
  correccion: 'Corrección',
  rechazado: 'Rechazada',
  vacio: 'Sin dato',
};

/**
 * Resumen del credito: su estado (uno de ESTADOS), una linea que dice que
 * hacer o donde va, y cuantas etapas lleva cumplidas.
 */
export function resumen(credito) {
  const estados = ETAPAS.map((e) => ({ etapa: e, estado: estadoEtapa(credito.etapas?.[e]) }));
  const cumplidas = estados.filter((e) => e.estado === 'ok').length;
  const totales = ETAPAS.length;
  const de = (estado) => estados.filter((e) => e.estado === estado).map((e) => e.etapa);
  const base = { cumplidas, totales };

  const rechazadas = de('rechazado');
  if (rechazadas.length) {
    return { ...base, estado: 'rechazado', etiqueta: 'Rechazado', detalle: `Rechazado en ${ETAPA_NOMBRE[rechazadas[0]]}` };
  }
  if (estados.at(-1).estado === 'ok' || cumplidas === totales) {
    return { ...base, estado: 'autorizado', etiqueta: 'Autorizado', detalle: 'Autorizado por Dinamo' };
  }
  const corregir = de('correccion');
  if (corregir.length) {
    return {
      ...base,
      estado: 'correccion',
      etiqueta: 'Corrección',
      detalle: `Corregir: ${corregir.map((e) => ETAPA_NOMBRE[e]).join(', ')}`,
      etapasCorregir: corregir,
    };
  }
  const actual = estados.find((e) => e.estado !== 'ok');
  return { ...base, estado: 'proceso', etiqueta: 'En proceso', detalle: `En ${ETAPA_NOMBRE[actual.etapa]}` };
}

/** Cuantos creditos hay en cada estado. */
export function contar(creditos) {
  const cuenta = Object.fromEntries(ORDEN_ESTADOS.map((e) => [e, 0]));
  for (const c of creditos) cuenta[resumen(c).estado] += 1;
  return cuenta;
}

/** Ordena para que primero salga lo que pide accion (correccion, rechazo). */
export function ordenar(creditos) {
  const peso = (c) => ORDEN_ESTADOS.indexOf(resumen(c).estado);
  return [...creditos].sort((a, b) => peso(a) - peso(b));
}

/** Fecha ISO -> "hace 5 min" / "hace 2 h" / "14 oct 10:15". */
export function hace(iso, ahora = Date.now()) {
  if (!iso) return '—';
  const ms = ahora - Date.parse(iso);
  if (!(ms >= 0)) return formatoFecha(iso);
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  return formatoFecha(iso);
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function formatoFecha(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MESES[d.getMonth()]} ${hh}:${mm}`;
}

/** Sin latido en este tiempo, una máquina se da por desconectada. */
export const LATIDO_MAXIMO_MS = 3 * 60 * 1000;

/** Máquinas activas que dieron latido hace poco. */
export function maquinasVivas(panel, ahora = Date.now()) {
  return (panel?.agentes ?? []).filter(
    (a) => a.activo && a.ultimo_latido && ahora - Date.parse(a.ultimo_latido) < LATIDO_MAXIMO_MS,
  );
}

/** Cuándo toca la siguiente lectura automática (ISO), o null. */
export function proximaLectura(estado) {
  if (!estado?.ultima_sync) return null;
  return new Date(Date.parse(estado.ultima_sync) + (estado.intervalo_min ?? 30) * 60000).toISOString();
}

/**
 * Indicador de Procesos: { tono: ok | leyendo | apagado | error, texto, corto }.
 * `corto` va en la píldora cuando no se está leyendo: lo que importa ahí es de
 * cuándo son los datos de las tarjetas; el motivo completo sale en la ventana.
 * `panel` es lo que devuelve dinamo_panel().
 */
export function estadoEnVivo(panel, ahora = Date.now()) {
  if (!panel?.estado) return { tono: 'apagado', texto: 'Dinamo sin conectar', corto: 'sin conectar' };
  const e = panel.estado;
  const leida = e.ultima_sync ? hace(e.ultima_sync, ahora) : null;
  const vivas = maquinasVivas(panel, ahora).length;
  if (e.tipo_error === 'login') return { tono: 'error', texto: 'Revisa la contraseña de Dinamo', corto: leida ?? 'con error' };
  if (e.ultimo_error) return { tono: 'error', texto: e.ultimo_error, corto: leida ?? 'con error' };
  if (!vivas) {
    return { tono: 'apagado', texto: leida ? `Sin máquinas · leída ${leida}` : 'Sin máquinas conectadas', corto: leida ?? 'sin conectar' };
  }
  if (e.leyendo || e.solicitud_desde) return { tono: 'leyendo', texto: 'Leyendo Dinamo…' };
  const maquinas = vivas === 1 ? '1 máquina' : `${vivas} máquinas`;
  return { tono: 'ok', texto: e.ultima_sync ? `En vivo · ${hace(e.ultima_sync, ahora)} · ${maquinas}` : `En vivo · ${maquinas}` };
}

/** Filtra por texto (cliente, folio, moto, esquema) y por estado del resumen. */
export function filtrar(creditos, { texto = '', estado = 'todos' } = {}) {
  const q = texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
  return creditos.filter((c) => {
    if (estado !== 'todos' && resumen(c).estado !== estado) return false;
    if (!q) return true;
    return [c.cliente, c.folio, c.moto, c.esquema]
      .join(' ')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .includes(q);
  });
}

// ─── Lo que la máquina leyó, resumido para la tarjeta ───────────────────────
//
// Cada lectura ya trae el detalle de todos los créditos. `resumirDetalle` lo
// reduce a lo que cabe en una tarjeta: qué dato falta corregir, qué se dijo y
// cuándo. Lo calcula el servidor de la bandeja al guardar cada detalle (campo
// `resumenDetalle`; su copia está en bandeja-dinamo/api/_resumen.js) para que
// llegue por el mismo canal en vivo. Aquí lo usan el modo demo y las pruebas.

const limpio = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();

/** «DATOS PERSONALES DEL CLIENTE» → «Datos personales del cliente». */
export function oracion(t) {
  return limpio(t).toLowerCase().replace(/\p{L}/u, (c) => c.toUpperCase());
}

/** Título de un bloque de Dinamo, corto: «REFERENCIAS PERSONALES O FAMILIARES 2» → «Referencia 2». */
export function tituloCorto(t) {
  const ref = limpio(t).match(/^referencias?\b.*?(\d+)$/i);
  if (ref) return `Referencia ${ref[1]}`;
  return oracion(t).replace(/^Datos personales del/, 'Datos del');
}

/** Primera fecha «dd/mm/aaaa [hh:mm]» de un texto, en milisegundos (o null). */
export function fechaDinamo(t) {
  const m = String(t ?? '').match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2}))?/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0)).getTime() : null;
}

/**
 * Último comentario de un bloque de Call center. Dinamo los junta en un texto:
 * «(USUARIO)-> COMENTARIO 844-1234567 03/11/2026 10:05:22». Se quitan el
 * usuario y los teléfonos de las referencias: en la tarjeta no hacen falta y
 * siguen completos en la ventana de detalle.
 */
export function ultimoComentarioCC(t) {
  const texto = String(t ?? '');
  const partes = [...texto.matchAll(/([\s\S]*?)(\d{2}\/\d{2}\/\d{4}\s+\d{1,2}:\d{1,2}(?::\d{1,2})?)/g)];
  const ultima = partes.at(-1);
  const nota = limpio(ultima ? ultima[1] : texto)
    .replace(/^\([^)]*\)\s*-?>?\s*/, '')
    .replace(/\+?\d[\d\s-]{6,}\d/g, '')
    .replace(/\*+/g, '');
  return { nota: oracion(nota).replace(/\s+([.,])/g, '$1').replace(/^[\W_]+$/, ''), fecha: ultima ? fechaDinamo(ultima[2]) : null };
}

/**
 * Comentarios de los analistas de buró, del más viejo al más nuevo. La fecha
 * llega partida en renglones: «-(USUARIO) 03⏎11⏎2026|10:05COMENTARIO».
 */
export function comentariosBNC(t) {
  return [...String(t ?? '').matchAll(/-?\([^)]*\)\s*(\d{2})[\s/]+(\d{2})[\s/]+(\d{4})\|(\d{1,2}):(\d{1,2})([\s\S]*?)(?=-\([^)]*\)\s*\d{2}[\s/]|$)/g)].map((m) => ({
    fecha: new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]).getTime(),
    texto: oracion(m[6]),
  }));
}

/** { pendientes: [{ etapa, que, nota, fecha, rechazo }], movimientos: [{ etapa, texto, fecha }] } */
export function resumirDetalle(datos) {
  const pendientes = [];
  const movimientos = [];
  const mov = (etapa, texto, fecha) => limpio(texto) && fecha && movimientos.push({ etapa, texto: oracion(texto), fecha });

  for (const v of datos?.vf?.visitas ?? []) {
    const ultimo = v.historial?.[0];
    for (const h of v.historial ?? []) mov('VF', h.comentario, fechaDinamo(h.fecha));
    if (/^no recomendad/i.test(limpio(v.estatus)))
      pendientes.push({ etapa: 'VF', que: tituloCorto(v.titulo), nota: oracion(ultimo?.comentario), fecha: fechaDinamo(ultimo?.fecha), rechazo: true });
  }
  for (const c of comentariosBNC(datos?.bnc?.comentarios)) mov('BNC', c.texto, c.fecha);
  for (const b of datos?.cc?.bloques ?? []) {
    const { nota, fecha } = ultimoComentarioCC(b.comentarios);
    mov('CC', `${tituloCorto(b.titulo)}: ${nota}`, nota ? fecha : null);
    if (/^corregir/i.test(limpio(b.estatus))) pendientes.push({ etapa: 'CC', que: tituloCorto(b.titulo), nota, fecha, rechazo: false });
  }
  const ec = datos?.ec;
  for (const h of ec?.historial ?? []) mov('EC', h.comentario, fechaDinamo(h.fecha));
  if (/^corregir/i.test(limpio(ec?.estatus))) {
    const h = ec.historial?.[0];
    pendientes.push({ etapa: 'EC', que: null, nota: oracion(h?.comentario), fecha: fechaDinamo(h?.fecha), rechazo: false });
  }
  const buro = comentariosBNC(datos?.bnc?.comentarios).at(-1) ?? null;
  movimientos.sort((a, b) => b.fecha - a.fecha);
  return { pendientes, movimientos: movimientos.slice(0, 3), buro };
}

/**
 * Lo que dice la tarjeta: { estado, titulo, pendientes, movimientos, cumplidas, totales }.
 * Si Dinamo marca una etapa por corregir pero no explica qué, se dice así en
 * vez de inventar un motivo.
 */
export function lecturaTarjeta(credito) {
  const r = resumen(credito);
  const { pendientes: dichos = [], movimientos = [], buro = null } = credito.resumenDetalle ?? {};
  // Las etapas llegan en cada lectura y el resumen un poco después: lo que ya se autorizó no se pide.
  const leidos = dichos.filter((p) => estadoEtapa(credito.etapas?.[p.etapa]) !== 'ok');
  const pendientes = [...leidos];
  for (const e of ETAPAS) {
    const estado = estadoEtapa(credito.etapas?.[e]);
    if (!['correccion', 'rechazado'].includes(estado) || leidos.some((p) => p.etapa === e)) continue;
    // Sin resumen todavía (el servidor no lo ha mandado) el motivo sí puede estar en el detalle.
    const porLeer = !credito.resumenDetalle && ['BNC', 'VF', 'CC', 'EC'].includes(e);
    const dicho =
      e === 'BNC' && buro
        ? { nota: buro.texto, fecha: buro.fecha }
        : { nota: porLeer ? 'Toca para ver el motivo.' : 'Dinamo no dice qué dato; revísalo en la intranet.', fecha: null };
    pendientes.push({ etapa: e, que: null, ...dicho, rechazo: estado === 'rechazado' });
  }
  pendientes.sort((a, b) => Number(b.rechazo) - Number(a.rechazo));
  const base = { estado: r.estado, cumplidas: r.cumplidas, totales: r.totales, movimientos, pendientes: r.estado === 'autorizado' ? [] : pendientes };
  if (r.estado === 'rechazado') return { ...base, titulo: r.detalle };
  if (r.estado === 'autorizado') return { ...base, titulo: 'Autorizado por Dinamo' };
  if (r.estado === 'correccion') return { ...base, titulo: `Corregir en ${ETAPA_NOMBRE[pendientes[0].etapa]}` };
  return { ...base, titulo: r.detalle };
}

/** Milisegundos → «4 nov». */
export function diaCorto(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getDate()} ${MESES[d.getMonth()]}`;
}
