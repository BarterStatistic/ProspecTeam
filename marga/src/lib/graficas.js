// Cálculos para dibujar las gráficas de Marga (componente GraficaMarga.jsx). Lógica pura, probada en
// graficas.test.js. El formato de los datos y la elección de la forma viven en
// supabase/functions/_shared/bartersitoLogic.js (normalizarGrafica, elegirForma).

/** Colores de las series, pensados para el fondo azul marino de Marga (y distinguibles entre sí). */
export const COLORES = ['#56C6FA', '#FFD11A', '#34D399', '#F472B6', '#A78BFA', '#FB923C'];

/** Paso "bonito" (1, 2, 2.5, 5 × 10^n) para las marcas de un eje. */
function pasoBonito(rango, marcas) {
  const crudo = rango / Math.max(1, marcas);
  const pot = 10 ** Math.floor(Math.log10(crudo || 1));
  const n = crudo / pot;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pot;
}

/**
 * Escala de un eje que incluye el cero (salvo que `conCero` sea false). Devuelve
 * `{ min, max, marcas, y(v) }` donde `y` lleva un valor a 0..1.
 */
export function escala(valores, { marcas = 4, conCero = true } = {}) {
  const v = valores.filter(Number.isFinite);
  let lo = v.length ? Math.min(...v) : 0;
  let hi = v.length ? Math.max(...v) : 1;
  if (conCero) {
    lo = Math.min(0, lo);
    hi = Math.max(0, hi);
  }
  if (lo === hi) hi = lo + 1;
  const paso = pasoBonito(hi - lo, marcas);
  const min = Math.floor(lo / paso) * paso;
  const max = Math.ceil(hi / paso) * paso;
  const lista = [];
  for (let m = min; m <= max + paso / 2; m += paso) lista.push(Number(m.toFixed(10)));
  return { min, max, marcas: lista, y: (x) => (x - min) / (max - min || 1) };
}

/** Número corto para ejes y etiquetas: 1.2 mil, 3.4 M; con la unidad ($ antes, % y otras después). */
export function formatear(valor, unidad = '', { corto = false } = {}) {
  if (!Number.isFinite(valor)) return '—';
  const abs = Math.abs(valor);
  let s;
  if (corto && abs >= 1e6) s = `${(valor / 1e6).toLocaleString('es-MX', { maximumFractionDigits: 1 })} M`;
  else if (corto && abs >= 1e4) s = `${(valor / 1e3).toLocaleString('es-MX', { maximumFractionDigits: 1 })} mil`;
  else s = valor.toLocaleString('es-MX', { maximumFractionDigits: abs < 10 && !Number.isInteger(valor) ? 2 : 1 });
  if (!unidad) return s;
  if (unidad === '$') return `$${s}`;
  if (unidad === '%') return `${s} %`;
  return `${s} ${unidad}`;
}

/** Agrupa valores crudos en barras de histograma (regla de Sturges, entre 4 y 12 grupos). */
export function histograma(valores) {
  const v = valores.filter(Number.isFinite);
  if (!v.length) return [];
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const k = Math.max(4, Math.min(12, Math.ceil(Math.log2(v.length) + 1)));
  const ancho = pasoBonito(hi - lo || 1, k);
  const inicio = Math.floor(lo / ancho) * ancho;
  const grupos = [];
  for (let a = inicio; a <= hi || grupos.length === 0; a += ancho) grupos.push({ desde: a, hasta: a + ancho, cuenta: 0 });
  for (const x of v) {
    const i = Math.min(grupos.length - 1, Math.floor((x - inicio) / ancho));
    grupos[i].cuenta += 1;
  }
  return grupos;
}

/** Cuartil por interpolación lineal (valores ya ordenados). */
function cuartil(ord, q) {
  const pos = (ord.length - 1) * q;
  const base = Math.floor(pos);
  const resto = pos - base;
  return ord[base + 1] !== undefined ? ord[base] + resto * (ord[base + 1] - ord[base]) : ord[base];
}

/** Resumen de un diagrama de caja: mínimo, Q1, mediana, Q3 y máximo. */
export function cincoNumeros(valores) {
  const ord = valores.filter(Number.isFinite).sort((a, b) => a - b);
  if (!ord.length) return null;
  return { min: ord[0], q1: cuartil(ord, 0.25), mediana: cuartil(ord, 0.5), q3: cuartil(ord, 0.75), max: ord[ord.length - 1] };
}

/** Partes de un total para pastel y anillo: `[{ label, valor, fraccion, inicio }]` (inicio y fracción en 0..1). */
export function porciones(categorias, valores) {
  const total = valores.reduce((a, b) => a + Math.max(0, b), 0) || 1;
  let acumulado = 0;
  return categorias.map((label, i) => {
    const valor = Math.max(0, valores[i] ?? 0);
    const p = { label, valor, fraccion: valor / total, inicio: acumulado };
    acumulado += p.fraccion;
    return p;
  });
}

/** Cambio entre el primer y el último valor de una serie, en %, o null si no se puede calcular. */
export function tendencia(valores) {
  const v = valores.filter(Number.isFinite);
  if (v.length < 2 || v[0] === 0) return null;
  return ((v[v.length - 1] - v[0]) / Math.abs(v[0])) * 100;
}

/** Los datos de una gráfica como filas (la primera es el encabezado): para la tabla y el CSV. */
export function filasDatos(g) {
  if (g.valor != null) return [['', 'Valor', 'Meta'], [g.titulo || 'Avance', g.valor, g.meta]];
  if (g.puntos) return [['Etiqueta', g.ejes?.[0] ?? 'X', g.ejes?.[1] ?? 'Y'], ...g.puntos.map((p) => [p.label ?? '', p.x, p.y])];
  if (g.grupos) return [['Grupo', 'Valor'], ...g.grupos.flatMap((x) => x.valores.map((v) => [x.nombre, v]))];
  if (g.valores) return [['#', 'Valor'], ...g.valores.map((v, i) => [String(i + 1), v])];
  return [['', ...g.series.map((s) => s.nombre)], ...g.categorias.map((c, i) => [c, ...g.series.map((s) => s.valores[i])])];
}

/** Los datos de una gráfica como CSV (para Excel; con BOM para que respete los acentos). */
export function graficaACsv(g) {
  const esc = (x) => (/[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : String(x));
  return `\uFEFF${filasDatos(g).map((f) => f.map(esc).join(',')).join('\n')}`;
}
