// Lógica pura del chat con Bartersito desde Marga. JS plano, sin dependencias:
// la importan la Edge Function (Deno) y las pruebas (Vitest).

export const MAX_TEXTO = 2000;
export const SOLO_ADMIN = 'Solo el administrador puede hablar con Bartersito.';

// n8n descarta como "bot" (403, sin ejecución) las peticiones cuyo User-Agent no parece de navegador
// (ignoreBots en el webhook de Bartersito). Mismo arreglo que marga-agencia (PR #23, 2026-11-15):
// sin esto, desde el 16-nov todo mensaje desde Marga daba 403.
export const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

/** Limpia y valida el mensaje. Devuelve `{ texto }` o `{ error }`. */
export function validarMensaje(valor) {
  const texto = String(valor ?? '').trim();
  if (!texto) return { error: 'Escribe un mensaje.' };
  if (texto.length > MAX_TEXTO) {
    return { error: `El mensaje es muy largo (máximo ${MAX_TEXTO} caracteres).` };
  }
  return { texto };
}

/** ¿La fila de marga_users es de un administrador? */
export function esAdmin(fila) {
  return fila?.data?.role === 'admin';
}

// --- Modo conversación (2026-12-04) ---------------------------------------------------------------
// Bartersito puede acompañar su texto con bloques visuales: tablas, cifras, gráficas, imágenes,
// resúmenes, entregables (archivos o enlaces) y decisiones con botones. Los manda al final de su
// respuesta en un bloque de código con la etiqueta `marga`:
//
//   ```marga
//   [{ "tipo": "tabla", "titulo": "...", "columnas": ["A","B"], "filas": [["1","2"]] }]
//   ```
//
// Aquí se separan del texto y se limpian: todo lo que no tenga la forma esperada se descarta, y solo se
// aceptan direcciones https (nada de javascript: ni data:). Lo usan la Edge Function y el navegador.

export const MAX_BLOQUES = 12;
export const TIPOS_DECISION = {
  accion: ['aprobar', 'rechazar'],
  propuesta: ['aprobar', 'rechazar'],
  idea: ['autorizar', 'descartar'],
  pieza: ['publicar'],
};

const FENCE = /```marga[ \t]*\r?\n?([\s\S]*?)```/gi;
const corto = (v, n) => String(v ?? '').trim().slice(0, n);
const lista = (v) => (Array.isArray(v) ? v : []);

/** Id de un archivo de Google Drive a partir de cualquier enlace suyo, o null. */
export function idDrive(url) {
  const s = String(url ?? '');
  if (!/^https:\/\/(drive|docs)\.google\.com\//i.test(s)) return null;
  const m = s.match(/\/d\/([\w-]{10,})/) || s.match(/[?&]id=([\w-]{10,})/);
  return m ? m[1] : null;
}

/** Dirección https segura o null. */
export function urlSegura(valor) {
  const s = String(valor ?? '').trim();
  if (!/^https:\/\/[^\s"'<>]+$/i.test(s) || s.length > 2000) return null;
  try {
    return new URL(s).protocol === 'https:' ? s : null;
  } catch {
    return null;
  }
}

/** Dirección para mostrar una imagen: los enlaces de Drive pasan a su miniatura (la página no se ve en <img>). */
export function urlImagen(valor) {
  const id = idDrive(valor);
  if (id) return `https://drive.google.com/thumbnail?id=${id}&sz=w1200`;
  return urlSegura(valor);
}

const celda = (v) => (v == null ? '' : typeof v === 'number' ? v : corto(v, 200));

function filasGrafica(v) {
  return lista(v)
    .map((f) => ({ label: corto(f?.label, 60), value: Number(f?.value) }))
    .filter((f) => f.label && Number.isFinite(f.value))
    .slice(0, 12);
}

/** Un bloque limpio o null si no sirve. */
export function normalizarBloque(b) {
  if (!b || typeof b !== 'object') return null;
  const tipo = String(b.tipo ?? '');
  if (tipo === 'tabla') {
    const columnas = lista(b.columnas).map((c) => corto(c, 60)).filter(Boolean).slice(0, 12);
    if (!columnas.length) return null;
    const filas = lista(b.filas)
      .map((f) => (Array.isArray(f) ? f : columnas.map((c, i) => f?.[c] ?? f?.[i])))
      .map((f) => columnas.map((_, i) => celda(f[i])))
      .slice(0, 200);
    if (!filas.length) return null;
    return { tipo, titulo: corto(b.titulo, 120), columnas, filas };
  }
  if (tipo === 'kpis' || tipo === 'cifras') {
    const items = lista(b.items ?? b.cifras)
      .map((k) => ({ label: corto(k?.label, 60), valor: corto(k?.valor ?? k?.value, 40), nota: corto(k?.nota, 90) }))
      .filter((k) => k.label && k.valor)
      .slice(0, 8);
    return items.length ? { tipo: 'kpis', titulo: corto(b.titulo, 120), items } : null;
  }
  if (tipo === 'grafica') {
    const filas = filasGrafica(b.filas);
    return filas.length ? { tipo, titulo: corto(b.titulo, 120), filas } : null;
  }
  if (tipo === 'imagen') {
    const url = urlImagen(b.url);
    if (!url) return null;
    const abrir = urlSegura(b.abrir) ?? (idDrive(b.url) ? urlSegura(b.url) : url);
    return { tipo, url, abrir, pie: corto(b.pie, 160) };
  }
  if (tipo === 'resumen') {
    const puntos = lista(b.puntos).map((p) => corto(p, 300)).filter(Boolean).slice(0, 12);
    const texto = corto(b.texto, 1200);
    return puntos.length || texto ? { tipo, titulo: corto(b.titulo, 120) || 'Resumen', texto, puntos } : null;
  }
  if (tipo === 'entregable') {
    const url = urlSegura(b.url);
    const titulo = corto(b.titulo, 120);
    if (!url || !titulo) return null;
    return { tipo, titulo, url, formato: corto(b.formato ?? b.tipoArchivo, 20).toUpperCase(), descripcion: corto(b.descripcion, 240) };
  }
  if (tipo === 'decision') {
    const que = String(b.que ?? '');
    const id = corto(b.id, 40);
    if (!TIPOS_DECISION[que] || !/^\d+$/.test(id)) return null;
    return { tipo, que, id, titulo: corto(b.titulo, 200), detalle: corto(b.detalle, 400) };
  }
  if (tipo === 'sugerencias') {
    const items = lista(b.items).map((s) => corto(s, 80)).filter(Boolean).slice(0, 4);
    return items.length ? { tipo, items } : null;
  }
  return null;
}

/** Lista limpia de bloques (acepta un objeto suelto o un arreglo). */
export function normalizarBloques(valor) {
  const crudos = Array.isArray(valor) ? valor : valor && typeof valor === 'object' ? [valor] : [];
  return crudos.map(normalizarBloque).filter(Boolean).slice(0, MAX_BLOQUES);
}

/**
 * Separa los bloques ```marga``` del texto. Un bloque que no es JSON válido se quita del texto igual
 * (nunca se le enseña JSON crudo a Braulio).
 */
export function extraerBloques(texto) {
  const bloques = [];
  const limpio = String(texto ?? '').replace(FENCE, (_, cuerpo) => {
    try {
      bloques.push(...normalizarBloques(JSON.parse(cuerpo)));
    } catch {
      /* JSON roto: se descarta */
    }
    return '';
  });
  return { texto: limpio.replace(/\n{3,}/g, '\n\n').trim(), bloques: bloques.slice(0, MAX_BLOQUES) };
}

/**
 * Da forma a lo que contesta n8n. Acepta `{ output }` (salida del agente),
 * `{ texto }`, un arreglo con un solo elemento o texto suelto. Opcionales: `grafica`
 * (`[{ label, value }]`, la forma de antes) y `bloques`; además se leen los bloques ```marga```
 * que el agente deje dentro del texto.
 */
export function normalizarRespuesta(cuerpo) {
  const base = Array.isArray(cuerpo) ? cuerpo[0] : cuerpo;
  const crudo =
    typeof base === 'string'
      ? base
      : String(base?.texto ?? base?.output ?? base?.text ?? '').trim();
  const { texto: sinBloques, bloques: delTexto } = extraerBloques(crudo);
  const bloques = [...normalizarBloques(base?.bloques), ...delTexto].slice(0, MAX_BLOQUES);
  const texto = sinBloques || (bloques.length ? 'Aquí está.' : '');
  if (!texto) return null;

  const filas = filasGrafica(base?.grafica);
  const r = { texto };
  if (filas.length) r.grafica = filas;
  if (bloques.length) r.bloques = bloques;
  return r;
}
