// Catálogo de motos y esquemas de crédito — fuente única, compartida por el
// cotizador, el selector de motos del formulario y el cálculo de comisiones.
//
// Al arrancar, catalogoRemoto.js trae el catálogo compartido de Dinamo
// (Supabase, función catalogo()) y lo copia aquí con aplicarCatalogo(). Los
// datos de abajo son el respaldo si Supabase no responde: copiados del
// cotizador PT, calibrados contra las tablas oficiales con vigencia 25/08/2026.

/** [nombre, precio de lista, servicio preventivo] */
const RAW_MODELS = [
  ['U2', 21945, 2287], ['KF-RACER', 21971, 2287], ['U5', 26145, 2287],
  ['U5 175', 27720, 2287], ['METRO', 31395, 2250], ['ADVENTURE ELITE', 31395, 2250],
  ['ADVENTURE ELITE 175', 34545, 2250], ['ALIEN R 175', 32445, 2250],
  ['ROCKY 125', 37370, 2250], ['SCORPION 200', 39575, 2512], ['CUSTOM 150', 38745, 2287],
  ['CUSTOM BLACK', 43985, 2287], ['RAYO 175', 42945, 2287], ['CHOPPER', 38556, 2962],
  ['RENEGADA 250', 51650, 2962], ['SCORPION XT', 41895, 2512], ['RAYO ELITE 250', 52805, 2512],
  ['R2 GT', 55010, 2512], ['SPEEDFIRE SPDF 250', 56060, 3983], ['DNM 2.5', 61520, 2636],
  ['R4', 55335, 2962], ['HEAVY-B CAB', 62895, 4725], ['XTREME RLX 200', 57645, 2250],
  ['CROSS COUNTRY ADV', 55246, 2512], ['DNM 4 400', 75905, 3814], ['GOLIAT', 78110, 2250],
  ['B52 250', 68145, 4133], ['SUPER SPORT 400', 80315, 3814], ['HEAVY CAB - R 200', 69195, 4725],
  ['SKELETON', 81470, 3983], ['DNM 3.0', 83675, 2438], ['COMANDO', 83895, 3983],
  ['MOTO TX', 85995, 5832], ['MOLOTOV C2', 81795, 2437], ['HEAVY MAX 250', 94395, 7114],
  ['BANDID', 83895, 4766], ['HEAVY CAB 300', 90195, 5832],
];

export const MODELS = RAW_MODELS.map(([nombre, precio, servicio]) => ({
  nombre,
  precio,
  servicio,
}));

export const SCHEMES = {
  motonomina: {
    id: 'motonomina', label: 'Motonómina', min: 5, max: 75, termUnit: 'quincenas',
    terms: [12, 18, 24, 36, 48, 60, 72],
    levels: [
      { range: [0, 24.99], m: { 12: 0.101449, 18: 0.074421, 24: 0.060494, 36: 0.048471, 48: 0.043846, 60: 0.042256, 72: 0.040495 } },
      { range: [25, 29.99], m: { 12: 0.101440, 18: 0.074428, 24: 0.060498, 36: 0.048482, 48: 0.043838, 60: 0.042257, 72: 0.040493 } },
      { range: [30, 100], m: { 12: 0.097719, 18: 0.070579, 24: 0.056545, 36: 0.044170, 48: 0.039177, 60: 0.037233, 72: 0.035218 } },
    ],
  },
  credinamo: {
    id: 'credinamo', label: 'Credinamo', min: 10, max: 75, termUnit: 'quincenas',
    terms: [12, 18, 24, 36, 48, 60, 72],
    levels: [
      { range: [10, 19.99], m: { 12: 0.103978, 18: 0.077030, 24: 0.063198, 36: 0.051441, 48: 0.047086, 60: 0.045741, 72: 0.044146 } },
      { range: [20, 29.99], m: { 12: 0.101450, 18: 0.074411, 24: 0.060493, 36: 0.048478, 48: 0.043844, 60: 0.042268, 72: 0.040490 } },
      { range: [30, 49.99], m: { 12: 0.097719, 18: 0.070579, 24: 0.056545, 36: 0.044170, 48: 0.039177, 60: 0.037233, 72: 0.035218 } },
      // >=50%: calibrado contra la tabla oficial "CREDINAMO 50%" (vigencia 25/08/2026).
      { range: [50, 75], m: { 12: 0.101446, 18: 0.074417, 24: 0.060490, 36: 0.048469, 48: 0.043840, 60: 0.042260, 72: 0.040489 } },
    ],
  },
  motoxpress: {
    id: 'motoxpress', label: 'Motoxpress', min: 25, max: 75, termUnit: 'quincenas',
    terms: [12, 18, 24, 36, 48, 60, 72],
    levels: [
      { range: [0, 100], m: { 12: 0.106526, 18: 0.079696, 24: 0.065980, 36: 0.054497, 48: 0.050399, 60: 0.049320, 72: 0.047874 } },
    ],
  },
  enganche50: {
    id: 'enganche50', label: '50% de Enganche', min: 50, max: 75, termUnit: 'quincenas',
    terms: [12, 18, 24, 36, 48, 60, 72],
    levels: [
      // Calibrado contra la tabla oficial "CREDINAMO 50%" (vigencia 25/08/2026):
      // reproduce al peso las 245 parcialidades publicadas (35 modelos x 7 plazos).
      { range: [0, 100], m: { 12: 0.101446, 18: 0.074417, 24: 0.060490, 36: 0.048469, 48: 0.043840, 60: 0.042260, 72: 0.040489 } },
    ],
  },
  motonomina_flex: {
    id: 'motonomina_flex', label: 'Motonómina Flex', min: 5, max: 75, termUnit: 'semanas',
    terms: [52, 65, 96, 128, 142, 154, 170],
    levels: [
      // Calibrado contra la tabla oficial "MOTONOMINA FLEX 5%" (vigencia 25/08/2026).
      // Solo se publicó el tramo de 5%; si aparecen tarifas para enganches
      // mayores, agregar niveles como en `motonomina`.
      { range: [0, 100], m: { 52: 0.028695, 65: 0.025093, 96: 0.0207137, 128: 0.018691, 142: 0.018162, 154: 0.017812, 170: 0.017455 } },
    ],
  },
  credinamo_flex: {
    id: 'credinamo_flex', label: 'Credinamo Flex', min: 10, max: 75, termUnit: 'semanas',
    terms: [52, 65, 96, 128, 142, 154, 170],
    levels: [
      { range: [10, 49.99], m: { 52: 0.029317, 65: 0.025751, 96: 0.021436, 128: 0.019474, 142: 0.018972, 154: 0.018641, 170: 0.018290 } },
      { range: [50, 75], m: { 52: 0.028701, 65: 0.025090, 96: 0.020707, 128: 0.018693, 142: 0.018158, 154: 0.017806, 170: 0.017467 } },
    ],
  },
  motoxpress_flex: {
    id: 'motoxpress_flex', label: 'Motoxpress Flex', min: 25, max: 75, termUnit: 'semanas',
    terms: [52, 65, 96, 128, 142, 144, 154, 170],
    levels: [
      { range: [0, 100], m: { 52: 0.029955, 65: 0.026416, 96: 0.022169, 128: 0.020269, 142: 0.019777, 144: 0.019714, 154: 0.019470, 170: 0.019148 } },
    ],
  },
};

export const SCHEME_IDS = [
  'motonomina', 'credinamo', 'motoxpress', 'enganche50',
  'motonomina_flex', 'credinamo_flex', 'motoxpress_flex',
];

let byName = new Map(MODELS.map((m) => [m.nombre, m]));

/** % de descuento al servicio preventivo mientras hay promoción (Buen Fin). */
export const DESC_SERVICIO_PROMO = 15;

/**
 * Copia un catálogo con la forma de catalogo() (ya validado) sobre MODELS y
 * SCHEMES, en el mismo objeto, para que los módulos que ya los importaron vean
 * los datos nuevos. De los esquemas solo cambian los números (rango, plazos y
 * factores); id y etiqueta se quedan. Un esquema que no venga conserva los
 * datos de respaldo. Devuelve true si algo cambió.
 */
export function aplicarCatalogo(cat) {
  const antes = JSON.stringify([MODELS, SCHEMES]);
  // Promociones vigentes (p. ej. Buen Fin): vienen en cat.promos y desaparecen
  // solas al desactivar la promoción. El descuento baja el precio de lista;
  // las de "solo contado" solo se indican, el crédito se cotiza a lista.
  const promos = cat.promos && typeof cat.promos === 'object' ? cat.promos : {};
  // Con cualquier promoción vigente, el servicio preventivo lleva su propio
  // descuento en todas las motos, tengan o no descuento ellas.
  const extra = Object.keys(promos).length > 0 ? { descServicio: DESC_SERVICIO_PROMO } : {};
  MODELS.splice(0, MODELS.length, ...cat.modelos.map(([nombre, precio, servicio]) => {
    const p = promos[nombre];
    if (!p || !(p.pct > 0)) return { nombre, precio, servicio, ...extra };
    const promo = { pct: p.pct, etiqueta: p.etiqueta || 'Promoción', soloContado: !!p.solo_contado };
    if (promo.soloContado) return { nombre, precio, servicio, promo, ...extra };
    return { nombre, precio: Math.round(precio * (1 - p.pct / 100)), precioLista: precio, servicio, promo, ...extra };
  }));
  for (const id of SCHEME_IDS) {
    const e = cat.esquemas[id];
    if (!e) continue;
    Object.assign(SCHEMES[id], {
      min: e.min,
      max: e.max,
      termUnit: e.termUnit,
      terms: [...e.terms],
      levels: e.levels.map((l) => ({
        range: [...l.range],
        m: Object.fromEntries(e.terms.map((t) => [t, l.m[t]])),
      })),
    });
  }
  byName = new Map(MODELS.map((m) => [m.nombre, m]));
  return JSON.stringify([MODELS, SCHEMES]) !== antes;
}

/** Modelo del catálogo por nombre exacto, o null. */
export function motoPorNombre(nombre) {
  return byName.get(nombre) ?? null;
}

/** Quita acentos, pasa a minúsculas y recorta. */
function slug(str) {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .trim();
}

const BY_SLUG = new Map(SCHEME_IDS.map((id) => [slug(SCHEMES[id].label), id]));
for (const id of SCHEME_IDS) BY_SLUG.set(id, id);

/**
 * Mapea una etiqueta de esquema guardada en Marga 1.5 ('Motonómina') a su id
 * ('motonomina'). Un valor desconocido se devuelve intacto, para no perder
 * datos capturados a mano.
 */
export function normalizarEsquema(valor) {
  if (!valor) return valor;
  return BY_SLUG.get(slug(valor)) ?? valor;
}

/**
 * Etiqueta legible de un esquema ('motonomina_flex' → 'Motonómina Flex').
 * Acepta ids y etiquetas viejas de Marga 1.5; un valor desconocido se
 * devuelve intacto.
 */
export function etiquetaEsquema(valor) {
  return SCHEMES[normalizarEsquema(valor)]?.label ?? valor;
}
