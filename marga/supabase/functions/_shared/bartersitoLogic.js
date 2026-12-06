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

// --- Gráficas (2026-12-06) -----------------------------------------------------------------------
// Marga elige la gráfica que mejor cuenta el dato (`forma`); si no la manda o no le queda a los
// datos, se elige aquí (elegirForma). Formatos que acepta un bloque `grafica`:
//   categorías y series   { categorias: ["Ene","Feb"], series: [{ nombre, valores: [3, 5] }] }
//   la forma de antes     { filas: [{ label, value }] }            (una sola serie)
//   avance contra meta    { valor: 18, meta: 25 }                  (progreso, medidor, barra)
//   puntos sueltos        { puntos: [{ x, y, label? }], ejes: ["Gasto","Leads"] }   (dispersión)
//   valores crudos        { valores: [12, 15, 9, ...] }            (histograma)
//   grupos de valores     { grupos: [{ nombre, valores: [...] }] } (diagrama de caja)
// Opcionales: titulo, subtitulo, unidad ("$", "%", "leads"...), apilada (true), nota.

export const FORMAS = {
  barras: 'Barras',
  barras_horizontales: 'Barras horizontales',
  barras_apiladas: 'Barras apiladas',
  lineal: 'Líneas',
  area: 'Área',
  circular: 'Pastel',
  anillo: 'Anillo',
  embudo: 'Embudo',
  dispersion: 'Dispersión',
  histograma: 'Histograma',
  caja: 'Caja',
  progreso_radial: 'Progreso radial',
  medidor: 'Medidor',
  barra_progreso: 'Barra de progreso',
};
const ALIAS_FORMA = {
  barra: 'barras', columnas: 'barras', bar: 'barras', horizontal: 'barras_horizontales', apiladas: 'barras_apiladas',
  linea: 'lineal', lineas: 'lineal', line: 'lineal', pastel: 'circular', pie: 'circular', dona: 'anillo',
  donut: 'anillo', funnel: 'embudo', scatter: 'dispersion', boxplot: 'caja', progreso: 'progreso_radial',
  disco: 'medidor', gauge: 'medidor', velocimetro: 'medidor', barra_de_progreso: 'barra_progreso',
};
export const MAX_SERIES = 6;
export const MAX_PUNTOS = 60;

const num = (v) => {
  if (typeof v === 'number') return v;
  const n = Number(String(v ?? '').replace(/[$,%\s]/g, ''));
  return Number.isFinite(n) ? n : NaN;
};
const numeros = (v, n = 500) => lista(v).map(num).filter(Number.isFinite).slice(0, n);
const sinAcentos = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export function formaValida(v) {
  const k = sinAcentos(v).replace(/[\s-]+/g, '_');
  return FORMAS[k] ? k : ALIAS_FORMA[k] ?? null;
}

// Meses, días, semanas, fechas o años: el eje es tiempo y conviene una línea o un área.
const TIEMPO = /^(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic|lun|mar|mie|jue|vie|sab|dom|sem|semana|dia|mes|q[1-4]|t[1-4]|20\d\d|\d{1,2}[/-]\d{1,2}|\d{4}-\d{2})/;
export const esTiempo = (categorias) => categorias.length >= 3 && categorias.filter((c) => TIEMPO.test(sinAcentos(c))).length >= categorias.length * 0.7;

// Etapas de un proceso: si bajan en orden, se ve mejor como embudo.
const ETAPAS = /(lead|prospect|contact|cita|visita|apto|document|solicitud|credito|aprobad|venta|vendid|entreg|cerrad|interes|respond|calient)/;

/**
 * Qué forma conviene a estos datos. Si la que pidió Marga no les queda (un pastel con negativos, una
 * línea con dos puntos...), se cambia por una que sí.
 */
export function elegirForma(g, pedida = g?.forma) {
  const compatibles = formasCompatibles(g);
  if (pedida && compatibles.includes(pedida)) return pedida;
  if (g.valor != null) return 'progreso_radial';
  if (g.puntos?.length) return 'dispersion';
  if (g.grupos?.length) return 'caja';
  if (g.valores?.length) return 'histograma';
  const cats = g.categorias ?? [];
  const series = g.series ?? [];
  const una = series.length === 1 ? series[0].valores : null;
  if (esTiempo(cats)) return series.length > 1 && g.apilada ? 'area' : series.length > 1 ? 'lineal' : 'area';
  if (series.length > 1) return g.apilada ? 'barras_apiladas' : 'barras';
  if (una && cats.length >= 3 && cats.length <= 7 && cats.filter((c) => ETAPAS.test(sinAcentos(c))).length >= cats.length - 1
    && una.every((v, i) => i === 0 || v <= una[i - 1])) return 'embudo';
  if (una && g.unidad === '%' && cats.length <= 6 && una.every((v) => v >= 0) && Math.abs(una.reduce((a, b) => a + b, 0) - 100) <= 2) return 'anillo';
  if (cats.length > 8 || cats.some((c) => c.length > 14)) return 'barras_horizontales';
  return 'barras';
}

/** Formas que sí sirven para estos datos (las que se ofrecen al cambiar de gráfica). */
export function formasCompatibles(g) {
  if (g.valor != null) return ['progreso_radial', 'medidor', 'barra_progreso'];
  if (g.puntos?.length) return ['dispersion'];
  if (g.grupos?.length) return ['caja'];
  if (g.valores?.length) return ['histograma'];
  const cats = g.categorias ?? [];
  const series = g.series ?? [];
  if (!cats.length || !series.length) return [];
  const f = ['barras', 'barras_horizontales'];
  if (series.length > 1) f.push('barras_apiladas');
  if (cats.length >= 2) f.push('lineal', 'area');
  const positivos = series.every((s) => s.valores.every((v) => v >= 0));
  if (series.length === 1 && positivos && cats.length <= 10) f.push('circular', 'anillo', 'embudo');
  return f;
}

/** Una gráfica limpia o null. Siempre sale con `forma` resuelta. */
export function normalizarGrafica(b) {
  const g = { tipo: 'grafica', titulo: corto(b.titulo, 120) };
  const sub = corto(b.subtitulo, 160);
  if (sub) g.subtitulo = sub;
  const unidad = corto(b.unidad, 12);
  if (unidad) g.unidad = unidad;
  const nota = corto(b.nota, 240);
  if (nota) g.nota = nota;
  if (b.apilada === true) g.apilada = true;

  const valor = num(b.valor);
  if (Number.isFinite(valor) && b.valor != null && b.valor !== '') {
    const meta = num(b.meta);
    g.valor = valor;
    g.meta = Number.isFinite(meta) && meta > 0 ? meta : g.unidad === '%' ? 100 : Math.max(valor, 1);
  } else if (lista(b.puntos).length) {
    g.puntos = lista(b.puntos)
      .map((p) => ({ x: num(p?.x), y: num(p?.y), label: corto(p?.label, 40) }))
      .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
      .slice(0, 200);
    const ejes = lista(b.ejes).map((e) => corto(e, 30));
    g.ejes = [ejes[0] || 'X', ejes[1] || 'Y'];
    if (!g.puntos.length) return null;
  } else if (lista(b.grupos).length) {
    g.grupos = lista(b.grupos)
      .map((x) => ({ nombre: corto(x?.nombre ?? x?.label, 40), valores: numeros(x?.valores) }))
      .filter((x) => x.nombre && x.valores.length >= 2)
      .slice(0, 8);
    if (!g.grupos.length) return null;
  } else if (lista(b.valores).length && !lista(b.series).length && !lista(b.categorias).length) {
    g.valores = numeros(b.valores, 1000);
    if (g.valores.length < 3) return null;
  } else {
    let categorias = lista(b.categorias).map((c) => corto(c, 40)).filter(Boolean).slice(0, MAX_PUNTOS);
    let series = lista(b.series)
      .map((s, i) => ({ nombre: corto(s?.nombre ?? s?.label, 40) || `Serie ${i + 1}`, valores: lista(s?.valores ?? s?.data).map(num) }))
      .filter((s) => s.valores.some(Number.isFinite))
      .slice(0, MAX_SERIES);
    if (!categorias.length || !series.length) {
      // La forma de antes: [{ label, value }].
      const todas = lista(b.filas)
        .map((f) => ({ label: corto(f?.label, 40), value: num(f?.value) }))
        .filter((f) => f.label && Number.isFinite(f.value))
        .slice(0, MAX_PUNTOS);
      if (!todas.length) return null;
      categorias = todas.map((f) => f.label);
      series = [{ nombre: corto(b.serie, 40) || g.titulo || 'Valor', valores: todas.map((f) => f.value) }];
    }
    g.categorias = categorias;
    g.series = series.map((s) => ({ nombre: s.nombre, valores: categorias.map((_, i) => (Number.isFinite(s.valores[i]) ? s.valores[i] : 0)) }));
  }
  g.forma = elegirForma(g, formaValida(b.forma));
  return g.forma ? g : null;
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
  if (tipo === 'grafica') return normalizarGrafica(b);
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
