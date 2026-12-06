// Chat con Bartersito desde Marga. Bartersito es el asistente personal del
// administrador (el mismo de Telegram); ver canUsarBartersito en permissions.js.
//
// El mensaje pasa por la Edge Function `marga-bartersito`, que comprueba que
// la sesión sea de administrador y lo reenvía a n8n con una clave que vive en
// el servidor: el navegador nunca conoce la dirección ni la clave de n8n.
// Mientras la función o su entrada en n8n no existan, se contesta que no está
// conectado en vez de inventar una respuesta.

import { canUsarBartersito } from './permissions.js';
import { normalizarRespuesta } from '../../supabase/functions/_shared/bartersitoLogic.js';

export const SUGERENCIAS = [
  '¿Qué anuncio trae más calientes?',
  '¿Cuánto llevo gastado este mes?',
  'Resumen de hoy',
];

/** Sugerencias del modo conversación (más largas: cosas que Marga puede hacer, no solo contar). */
export const SUGERENCIAS_CONVERSACION = [
  'Resumen de hoy',
  '¿Qué anuncio trae más calientes?',
  '¿Quién tiene clientes sin atender?',
  'Enséñame las piezas en revisión',
  'Hazme la tabla de ventas del mes por vendedor',
  '¿Cómo van los clientes este año?',
  '¿Cuánto llevo gastado este mes?',
];

export const SALUDO = 'Hola, soy Marga. Pregúntame por los anuncios, los leads o las ventas, o pídeme que haga algo.';

export const SIN_CONEXION =
  'Todavía no estoy conectado a Marga. Mientras tanto, escríbeme por Telegram.';

// Respuestas de muestra, solo para el modo demo (con los mismos bloques que manda n8n).
const DEMO = {
  '¿Qué anuncio trae más calientes?': {
    texto: 'El de “Te autorizamos al instante”: 17 calientes de 131 leads. Te dejo el detalle por anuncio.',
    bloques: [
      {
        tipo: 'tabla',
        titulo: 'Anuncios · últimos 7 días',
        columnas: ['Anuncio', 'Leads', 'Calientes', 'Costo por lead'],
        filas: [
          ['Te autorizamos al instante', 131, 17, '$18'],
          ['5% de enganche', 104, 16, '$21'],
          ['Potencia y estilo', 77, 9, '$26'],
          ['Reel de entrega', 41, 5, '$33'],
        ],
      },
      {
        tipo: 'grafica',
        titulo: 'Calientes por anuncio',
        filas: [
          { label: 'Te autorizamos', value: 17 },
          { label: '5% de enganche', value: 16 },
          { label: 'Potencia y estilo', value: 9 },
          { label: 'Reel de entrega', value: 5 },
        ],
      },
      { tipo: 'sugerencias', items: ['Súbele presupuesto al primero', '¿Cuál apago?'] },
    ],
  },
  '¿Cuánto llevo gastado este mes?': {
    texto: '$6,550 en anuncios de la cuenta propia. El gasto de la cuenta interna no lo puedo ver.',
    bloques: [
      {
        tipo: 'kpis',
        items: [
          { label: 'Gasto del mes', valor: '$6,550', nota: '+12 % contra noviembre' },
          { label: 'Leads', valor: '325', nota: '242 de la cuenta interna' },
          { label: 'Costo por lead', valor: '$20' },
        ],
      },
    ],
  },
  '¿Cómo van los clientes este año?': {
    texto: 'Van creciendo: diciembre cierra con 41 clientes nuevos, el mejor mes del año. El cuello de botella está entre cita y venta.',
    bloques: [
      {
        tipo: 'grafica',
        forma: 'area',
        titulo: 'Clientes nuevos por mes',
        subtitulo: '2026 · leads que llegaron a cita',
        categorias: ['Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'],
        series: [{ nombre: 'Clientes', valores: [18, 22, 19, 27, 34, 41] }],
      },
      {
        tipo: 'grafica',
        forma: 'embudo',
        titulo: 'De lead a venta · diciembre',
        categorias: ['Leads', 'Contactados', 'Citas', 'Aptos', 'Ventas'],
        series: [{ nombre: 'Personas', valores: [325, 214, 41, 23, 12] }],
      },
      { tipo: 'grafica', forma: 'progreso_radial', titulo: 'Meta de ventas de diciembre', valor: 12, meta: 20, unidad: 'motos' },
      { tipo: 'sugerencias', items: ['¿Por qué se caen entre cita y venta?', 'Compáralo con 2025'] },
    ],
  },
  'Resumen de hoy': {
    texto: 'Va bien el día. Lo más urgente: 4 calientes sin atender y una acción esperando tu visto bueno.',
    bloques: [
      {
        tipo: 'resumen',
        titulo: 'Hoy en ProspecTeam',
        puntos: [
          '18 leads nuevos, 7 calientes.',
          '4 calientes llevan más de una hora sin que nadie les escriba (3 de Emmanuel).',
          'La pieza #24 está lista para publicarse.',
        ],
      },
      {
        tipo: 'imagen',
        url: 'https://images.unsplash.com/photo-1558981806-ec527fa84c39?w=900',
        pie: 'Pieza #24 · “5% de enganche” (muestra)',
      },
      {
        tipo: 'decision',
        que: 'accion',
        id: '13',
        titulo: 'Pasar a María López a Emmanuel Bernal',
        detalle: 'Lleva 2 h sin atender y es de su guardia.',
      },
      {
        tipo: 'entregable',
        titulo: 'Reporte del Supervisor de Alex',
        formato: 'PDF',
        url: 'https://example.com/reporte-supervisor.pdf',
        descripcion: 'Lunes 1 de diciembre · 6 propuestas',
      },
    ],
  },
};

/**
 * Manda una pregunta a Bartersito. Devuelve `{ texto, grafica? }`.
 * Rechaza a cualquier rol que no sea administrador, aunque alguien llegue a
 * llamarla sin pasar por la interfaz (el servidor lo comprueba otra vez).
 */
export async function preguntarBartersito(texto, { role, modo, store }) {
  if (!canUsarBartersito(role)) {
    throw new Error('Solo el administrador puede hablar con Marga.');
  }
  if (modo === 'demo') {
    await new Promise((r) => setTimeout(r, 450));
    return normalizarRespuesta(DEMO[String(texto).replace(/\s*\[voz\]$/i, '')] ?? { texto: 'Esto es el modo demo: aquí contestaría Marga con datos en vivo.' });
  }
  if (typeof store?.bartersito !== 'function') return { texto: SIN_CONEXION };
  try {
    // Se vuelve a limpiar aquí: si la Edge Function todavía es la versión anterior, los bloques
    // ```marga``` llegan dentro del texto y se separan en el navegador.
    const r = normalizarRespuesta(await store.bartersito(texto));
    return r?.texto ? r : { texto: SIN_CONEXION };
  } catch (err) {
    if (err?.sinInstalar || /no está conectado/i.test(err?.message ?? '')) return { texto: SIN_CONEXION };
    throw err;
  }
}

// --- Modo conversación ------------------------------------------------------------------------------

const CLAVE = 'marga.bartersito.conversacion';
export const MAX_GUARDADOS = 80;

/** Mensajes guardados en este navegador (la memoria de verdad está en n8n; esto es para volver a verlos). */
export function cargarConversacion(almacen = globalThis.localStorage) {
  try {
    const lista = JSON.parse(almacen?.getItem(CLAVE) ?? '[]');
    return Array.isArray(lista) ? lista.filter((m) => m && (m.de === 'yo' || m.de === 'bot') && typeof m.texto === 'string') : [];
  } catch {
    return [];
  }
}

export function guardarConversacion(mensajes, almacen = globalThis.localStorage) {
  try {
    // El saludo del día se arma de nuevo cada vez: no se guarda.
    const utiles = mensajes.filter((m) => !m.efimero).slice(-MAX_GUARDADOS);
    almacen?.setItem(CLAVE, JSON.stringify(utiles));
  } catch {
    /* sin espacio o modo privado: no pasa nada */
  }
}

export function borrarConversacion(almacen = globalThis.localStorage) {
  try {
    almacen?.removeItem(CLAVE);
  } catch {
    /* nada */
  }
}

const pesos = (n) => `$${Math.round(Number(n) || 0).toLocaleString('es-MX')}`;

/**
 * Lo primero que dice Marga al abrir el modo conversación, sin gastar IA: sale del resumen del
 * día (`marga_resumen_dia`, ya normalizado) y de lo que hay por decidir. Devuelve un mensaje con
 * cifras y sugerencias, o el saludo normal si no hay datos.
 */
export function saludoDelDia(resumen, { porDecidir = null, sinAtender = null, ahora = new Date() } = {}) {
  const h = ahora.getHours();
  const saludo = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  if (!resumen) {
    return { de: 'bot', efimero: true, texto: `${saludo}, Braulio. Platícame qué necesitas: te enseño datos, tablas e imágenes y hago lo que me pidas con tu visto bueno.` };
  }
  const hoy = resumen.alex.hoy;
  const decisiones = porDecidir ?? (resumen.decisiones.agencia ?? 0) + resumen.decisiones.alex;
  const partes = [`${hoy.conversaciones} conversaciones de Alex hoy`, `${hoy.aptos} aptos con documentos`];
  if (sinAtender) partes.push(`${sinAtender} prospectos sin atender`);
  const items = [
    { label: 'Conversaciones hoy', valor: String(hoy.conversaciones), nota: `${hoy.conDocumentos} con documentos` },
    { label: 'Aptos con documentos', valor: String(hoy.aptos), nota: `${resumen.alex.semana.aptos} en 7 días` },
    { label: 'Por decidir', valor: String(decisiones), nota: decisiones ? 'Te las enseño si quieres' : 'Nada pendiente' },
    { label: 'Gasto de ayer', valor: pesos(resumen.gasto.ayer), nota: `${pesos(resumen.gasto.mes)} en el mes` },
  ];
  if (sinAtender != null) items.splice(2, 0, { label: 'Sin atender', valor: String(sinAtender), nota: sinAtender ? 'Sin vendedor o sin contacto' : 'Todo atendido' });
  const sugerencias = [
    decisiones ? 'Enséñame lo que tengo por decidir' : null,
    sinAtender ? '¿Quién tiene clientes sin atender?' : null,
    'Resumen de hoy',
    '¿Qué anuncio trae más calientes?',
  ].filter(Boolean).slice(0, 4);
  return {
    de: 'bot',
    efimero: true,
    texto: `${saludo}, Braulio. Así va el día: ${partes.join(', ')}. ¿Por dónde empezamos?`,
    bloques: [{ tipo: 'kpis', items: items.slice(0, 5) }, { tipo: 'sugerencias', items: sugerencias }],
  };
}

/** Texto que se lee en voz alta: sin bloques, emojis ni enlaces. */
export function textoParaVoz(texto) {
  return String(texto ?? '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#>]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900);
}

/** CSV de una tabla (para descargarla como entregable). Escapa comillas, comas y saltos. */
export function tablaACsv({ columnas, filas }) {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\ufeff' + [columnas, ...filas].map((f) => f.map(esc).join(',')).join('\r\n');
}
