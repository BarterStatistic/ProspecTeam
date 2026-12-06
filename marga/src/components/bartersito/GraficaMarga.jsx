import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BarChart3, Download, Image as ImagenIcono, Maximize2, Table2, Tag, TrendingDown, TrendingUp, X } from 'lucide-react';
import { esTiempo, FORMAS, formasCompatibles, normalizarGrafica } from '../../../supabase/functions/_shared/bartersitoLogic.js';
import { cincoNumeros, COLORES, escala, filasDatos, formatear, graficaACsv, histograma, porciones, tendencia } from '../../lib/graficas.js';
import { saveBlob } from '../../lib/saveFile.js';

// Gráficas de Marga: Marga elige la forma que mejor cuenta el dato (barras, líneas, área, pastel,
// anillo, embudo, dispersión, histograma, caja, progreso, medidor...). Se dibujan en SVG, con
// animación al aparecer (respeta «reducir movimiento»), valores al tocar o pasar el mouse, series que
// se prenden y apagan en la leyenda, y una ventana ampliada para cambiar de gráfica, ver los datos y
// descargarlos (PNG o CSV). Las animaciones viven en index.css (prefijo mg-).

/** Ancho real del contenedor, para dibujar a tamaño (el texto no se deforma). */
function useAncho(ref) {
  const [ancho, setAncho] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setAncho(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setAncho(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return ancho;
}

// En pantallas táctiles el globo se queda al levantar el dedo (si no, se vería solo mientras se toca).
const soloMouse = (fn) => (e) => {
  if (e.pointerType === 'mouse') fn();
};

const recorta = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const retraso = (i, total) => ({ '--mg-d': `${Math.min(i * (600 / Math.max(total, 1)), 600)}ms` });

/** Globo con los valores del punto tocado. */
function Globo({ globo }) {
  if (!globo) return null;
  return (
    <div
      className="pointer-events-none absolute z-10 min-w-[120px] -translate-x-1/2 -translate-y-full rounded-lg border border-white/10 bg-navy-900/95 px-2.5 py-1.5 text-[11.5px] shadow-xl"
      style={{ left: globo.x, top: globo.y - 6 }}
    >
      {globo.titulo && <p className="mb-0.5 font-semibold text-ink">{globo.titulo}</p>}
      {globo.filas.map((f) => (
        <p key={f.nombre} className="flex items-center justify-between gap-3 text-ink-muted">
          <span className="flex items-center gap-1.5">
            {f.color && <span className="inline-block h-2 w-2 rounded-full" style={{ background: f.color }} />}
            {f.nombre}
          </span>
          <span className="font-semibold tabular-nums text-ink">{f.valor}</span>
        </p>
      ))}
    </div>
  );
}

// --- Ejes cartesianos ---------------------------------------------------------------------------

function EjeY({ esc, alto, izq, der, arr, unidad }) {
  return esc.marcas.map((m) => {
    const y = arr + (1 - esc.y(m)) * alto;
    return (
      <g key={m}>
        <line x1={izq} x2={der} y1={y} y2={y} stroke="rgba(255,255,255,0.07)" strokeDasharray={m === 0 ? undefined : '3 4'} />
        <text x={izq - 6} y={y + 3.5} textAnchor="end" className="fill-ink-faint text-[10px]">{formatear(m, unidad, { corto: true })}</text>
      </g>
    );
  });
}

function EtiquetasX({ categorias, xDe, y, ancho }) {
  const cada = Math.max(1, Math.ceil((categorias.length * 46) / Math.max(ancho, 1)));
  const max = Math.max(4, Math.floor((ancho / categorias.length) * cada / 6.2));
  return categorias.map((c, i) =>
    i % cada === 0 ? (
      <text key={`${c}-${i}`} x={xDe(i)} y={y} textAnchor="middle" className="fill-ink-faint text-[10px]">{recorta(c, max)}</text>
    ) : null,
  );
}

/** Barras verticales (agrupadas o apiladas) e histograma. */
function Barras({ g, ancho, alto, ocultas, valores, setGlobo, apiladas = false, pegadas = false }) {
  const series = g.series.map((s, i) => ({ ...s, i })).filter((s) => !ocultas.has(s.i));
  const n = g.categorias.length;
  const totales = g.categorias.map((_, c) => series.reduce((a, s) => a + Math.max(0, s.valores[c]), 0));
  const negativos = g.categorias.map((_, c) => series.reduce((a, s) => a + Math.min(0, s.valores[c]), 0));
  const esc = escala(apiladas ? [...totales, ...negativos] : series.flatMap((s) => s.valores));
  const izq = 46;
  const der = ancho - 8;
  const arr = 14;
  const h = alto - arr - 26;
  const banda = (der - izq) / Math.max(n, 1);
  const hueco = pegadas ? 1 : banda * 0.22;
  const xDe = (c) => izq + banda * c + banda / 2;
  const yDe = (v) => arr + (1 - esc.y(v)) * h;
  const ceroY = yDe(0);
  const grupo = apiladas || series.length <= 1 ? 1 : series.length;
  // Con pocas categorías las barras no pasan de 64 px (si no, parecen bloques); se centran en su banda.
  const anchoBarra = pegadas ? banda - hueco : Math.min(64, (banda - hueco) / grupo);
  const centrar = pegadas ? 0 : (banda - hueco - anchoBarra * grupo) / 2;
  const mostrarValores = valores && n * Math.max(1, apiladas ? 1 : series.length) <= 24;

  return (
    <svg width={ancho} height={alto} role="img" aria-label={g.titulo || 'Gráfica de barras'}>
      <EjeY esc={esc} alto={h} izq={izq} der={der} arr={arr} unidad={g.unidad} />
      {g.categorias.map((cat, c) => {
        let base = 0;
        let baseNeg = 0;
        return (
          <g key={`${cat}-${c}`}>
            {series.map((s, k) => {
              const v = s.valores[c];
              let y0;
              let y1;
              let x;
              if (apiladas) {
                const desde = v >= 0 ? base : baseNeg;
                const hasta = desde + v;
                if (v >= 0) base = hasta;
                else baseNeg = hasta;
                y0 = yDe(desde);
                y1 = yDe(hasta);
                x = izq + banda * c + hueco / 2 + centrar;
              } else {
                y0 = ceroY;
                y1 = yDe(v);
                x = izq + banda * c + hueco / 2 + centrar + anchoBarra * k;
              }
              const top = Math.min(y0, y1);
              const alt = Math.max(1, Math.abs(y1 - y0));
              return (
                <g key={s.nombre}>
                  <rect
                    x={x + (pegadas ? 0 : 1)}
                    y={top}
                    width={Math.max(1, anchoBarra - (pegadas ? 0 : 2))}
                    height={alt}
                    rx={pegadas ? 0 : Math.min(4, anchoBarra / 4)}
                    fill={COLORES[s.i % COLORES.length]}
                    className={v >= 0 ? 'mg-crece' : 'mg-crece-abajo'}
                    style={retraso(c, n)}
                  />
                  {mostrarValores && !apiladas && (
                    <text x={x + anchoBarra / 2} y={v >= 0 ? top - 4 : top + alt + 11} textAnchor="middle" className="mg-aparece fill-ink text-[10px] font-semibold" style={retraso(c, n)}>
                      {formatear(v, g.unidad, { corto: true })}
                    </text>
                  )}
                </g>
              );
            })}
            {mostrarValores && apiladas && (
              <text x={xDe(c)} y={yDe(totales[c]) - 4} textAnchor="middle" className="mg-aparece fill-ink text-[10px] font-semibold" style={retraso(c, n)}>
                {formatear(totales[c], g.unidad, { corto: true })}
              </text>
            )}
            <rect
              x={izq + banda * c}
              y={arr}
              width={banda}
              height={h}
              fill="transparent"
              onPointerEnter={() => setGlobo({ x: xDe(c), y: arr + 8, titulo: cat, filas: series.map((s) => ({ nombre: s.nombre, color: COLORES[s.i % COLORES.length], valor: formatear(s.valores[c], g.unidad) })) })}
              onPointerLeave={soloMouse(() => setGlobo(null))}
            />
          </g>
        );
      })}
      <line x1={izq} x2={der} y1={ceroY} y2={ceroY} stroke="rgba(255,255,255,0.25)" />
      <EtiquetasX categorias={g.categorias} xDe={xDe} y={alto - 8} ancho={der - izq} />
    </svg>
  );
}

/** Barras horizontales: para nombres largos o muchas categorías. */
function BarrasH({ g, ancho, ocultas, valores, setGlobo }) {
  const series = g.series.map((s, i) => ({ ...s, i })).filter((s) => !ocultas.has(s.i));
  const fila = series.length > 1 ? 14 * series.length + 10 : 26;
  const alto = g.categorias.length * fila + 22;
  const izq = Math.min(150, Math.max(70, Math.max(...g.categorias.map((c) => c.length)) * 6.4));
  const der = ancho - (valores ? 52 : 10);
  const esc = escala(series.flatMap((s) => s.valores));
  const xDe = (v) => izq + esc.y(v) * (der - izq);
  const cero = xDe(0);
  return (
    <svg width={ancho} height={alto} role="img" aria-label={g.titulo || 'Gráfica de barras horizontales'}>
      {esc.marcas.map((m) => (
        <g key={m}>
          <line x1={xDe(m)} x2={xDe(m)} y1={4} y2={alto - 18} stroke="rgba(255,255,255,0.07)" strokeDasharray="3 4" />
          <text x={xDe(m)} y={alto - 5} textAnchor="middle" className="fill-ink-faint text-[10px]">{formatear(m, g.unidad, { corto: true })}</text>
        </g>
      ))}
      {g.categorias.map((cat, c) => {
        const y = 4 + c * fila;
        return (
          <g key={`${cat}-${c}`}>
            <text x={izq - 8} y={y + fila / 2 + 3} textAnchor="end" className="fill-ink-muted text-[11px]">{recorta(cat, Math.floor(izq / 6.4))}</text>
            {series.map((s, k) => {
              const v = s.valores[c];
              const alt = series.length > 1 ? 12 : 16;
              const yy = y + (fila - (series.length > 1 ? 14 * series.length : 16)) / 2 + k * 14;
              const x0 = Math.min(cero, xDe(v));
              return (
                <g key={s.nombre}>
                  <rect x={x0} y={yy} width={Math.max(1, Math.abs(xDe(v) - cero))} height={alt} rx={4} fill={COLORES[s.i % COLORES.length]} className="mg-crece-x" style={retraso(c, g.categorias.length)} />
                  {valores && (
                    <text x={Math.max(cero, xDe(v)) + 5} y={yy + alt / 2 + 3.5} className="mg-aparece fill-ink text-[10.5px] font-semibold" style={retraso(c, g.categorias.length)}>
                      {formatear(v, g.unidad, { corto: true })}
                    </text>
                  )}
                </g>
              );
            })}
            <rect
              x={0}
              y={y}
              width={ancho}
              height={fila}
              fill="transparent"
              onPointerEnter={() => setGlobo({ x: Math.min(ancho - 70, Math.max(70, cero + 60)), y: y + 4, titulo: cat, filas: series.map((s) => ({ nombre: s.nombre, color: COLORES[s.i % COLORES.length], valor: formatear(s.valores[c], g.unidad) })) })}
              onPointerLeave={soloMouse(() => setGlobo(null))}
            />
          </g>
        );
      })}
    </svg>
  );
}

/** Líneas o áreas: para ver crecimiento o caída en el tiempo. */
function Lineas({ g, ancho, alto, ocultas, valores, setGlobo, area = false }) {
  const series = g.series.map((s, i) => ({ ...s, i })).filter((s) => !ocultas.has(s.i));
  const apilar = area && g.apilada && series.length > 1;
  const acumuladas = [];
  series.forEach((s, k) => acumuladas.push(s.valores.map((v, c) => v + (apilar && k ? acumuladas[k - 1][c] : 0))));
  const todos = (apilar ? acumuladas : series.map((s) => s.valores)).flat();
  const esc = escala(todos, { conCero: area || Math.min(...todos) >= 0 });
  const n = g.categorias.length;
  const izq = 46;
  const der = ancho - 14;
  const arr = 14;
  const h = alto - arr - 26;
  const xDe = (c) => (n <= 1 ? (izq + der) / 2 : izq + ((der - izq) * c) / (n - 1));
  const yDe = (v) => arr + (1 - esc.y(v)) * h;
  const [marca, setMarca] = useState(null);
  const mostrarValores = valores && n <= 16;

  return (
    <svg width={ancho} height={alto} role="img" aria-label={g.titulo || 'Gráfica de líneas'}>
      <defs>
        {series.map((s) => (
          <linearGradient key={s.i} id={`mg-deg-${s.i}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={COLORES[s.i % COLORES.length]} stopOpacity={apilar ? 0.55 : 0.35} />
            <stop offset="100%" stopColor={COLORES[s.i % COLORES.length]} stopOpacity={apilar ? 0.2 : 0.02} />
          </linearGradient>
        ))}
      </defs>
      <EjeY esc={esc} alto={h} izq={izq} der={der} arr={arr} unidad={g.unidad} />
      {[...series].reverse().map((s) => {
        const k = series.indexOf(s);
        const ys = apilar ? acumuladas[k] : s.valores;
        const pts = ys.map((v, c) => `${xDe(c).toFixed(1)},${yDe(v).toFixed(1)}`);
        const piso = apilar && k ? acumuladas[k - 1].map((v, c) => `${xDe(c).toFixed(1)},${yDe(v).toFixed(1)}`).reverse() : [`${xDe(n - 1)},${yDe(Math.max(esc.min, 0))}`, `${xDe(0)},${yDe(Math.max(esc.min, 0))}`];
        const color = COLORES[s.i % COLORES.length];
        return (
          <g key={s.nombre}>
            {area && <polygon points={[...pts, ...piso].join(' ')} fill={`url(#mg-deg-${s.i})`} className="mg-aparece" />}
            <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="mg-traza" />
            {n <= 24 && ys.map((v, c) => (
              <circle key={c} cx={xDe(c)} cy={yDe(v)} r={marca === c ? 5 : 3} fill="#070E1D" stroke={color} strokeWidth={2} className="mg-aparece" style={retraso(c, n)} />
            ))}
            {mostrarValores && series.length === 1 && s.valores.map((v, c) => (
              <text key={`v${c}`} x={xDe(c)} y={yDe(ys[c]) - 9} textAnchor="middle" className="mg-aparece fill-ink text-[10px] font-semibold" style={retraso(c, n)}>
                {formatear(v, g.unidad, { corto: true })}
              </text>
            ))}
          </g>
        );
      })}
      {marca != null && <line x1={xDe(marca)} x2={xDe(marca)} y1={arr} y2={arr + h} stroke="rgba(255,255,255,0.25)" strokeDasharray="3 3" />}
      {g.categorias.map((cat, c) => {
        const paso = n <= 1 ? der - izq : (der - izq) / (n - 1);
        return (
          <rect
            key={`${cat}-${c}`}
            x={xDe(c) - paso / 2}
            y={arr}
            width={paso}
            height={h}
            fill="transparent"
            onPointerEnter={() => {
              setMarca(c);
              setGlobo({ x: Math.min(ancho - 70, Math.max(70, xDe(c))), y: arr + 8, titulo: cat, filas: series.map((s) => ({ nombre: s.nombre, color: COLORES[s.i % COLORES.length], valor: formatear(s.valores[c], g.unidad) })) });
            }}
            onPointerLeave={soloMouse(() => {
              setMarca(null);
              setGlobo(null);
            })}
          />
        );
      })}
      <EtiquetasX categorias={g.categorias} xDe={xDe} y={alto - 8} ancho={der - izq} />
    </svg>
  );
}

/** Dispersión: relación entre dos medidas (por ejemplo gasto contra leads por anuncio). */
function Dispersion({ g, ancho, alto, setGlobo }) {
  const ex = escala(g.puntos.map((p) => p.x), { conCero: false });
  const ey = escala(g.puntos.map((p) => p.y), { conCero: false });
  const izq = 46;
  const der = ancho - 14;
  const arr = 14;
  const h = alto - arr - 40;
  const xDe = (v) => izq + ex.y(v) * (der - izq);
  const yDe = (v) => arr + (1 - ey.y(v)) * h;
  return (
    <svg width={ancho} height={alto} role="img" aria-label={g.titulo || 'Diagrama de dispersión'}>
      <EjeY esc={ey} alto={h} izq={izq} der={der} arr={arr} />
      {ex.marcas.map((m) => (
        <text key={m} x={xDe(m)} y={arr + h + 14} textAnchor="middle" className="fill-ink-faint text-[10px]">{formatear(m, '', { corto: true })}</text>
      ))}
      <text x={(izq + der) / 2} y={alto - 6} textAnchor="middle" className="fill-ink-muted text-[10.5px]">{g.ejes[0]}</text>
      <text x={12} y={arr + h / 2} textAnchor="middle" transform={`rotate(-90 12 ${arr + h / 2})`} className="fill-ink-muted text-[10.5px]">{g.ejes[1]}</text>
      {g.puntos.map((p, i) => (
        <circle
          key={i}
          cx={xDe(p.x)}
          cy={yDe(p.y)}
          r={5}
          fill={COLORES[0]}
          fillOpacity={0.8}
          stroke="#070E1D"
          className="mg-brota"
          style={retraso(i, g.puntos.length)}
          onPointerEnter={() => setGlobo({ x: xDe(p.x), y: yDe(p.y), titulo: p.label, filas: [{ nombre: g.ejes[0], valor: formatear(p.x) }, { nombre: g.ejes[1], valor: formatear(p.y) }] })}
          onPointerLeave={soloMouse(() => setGlobo(null))}
        />
      ))}
    </svg>
  );
}

/** Diagrama de caja: cómo se reparten los valores de cada grupo (mínimo, cuartiles, mediana, máximo). */
function Caja({ g, ancho, alto, setGlobo }) {
  const resumenes = g.grupos.map((x) => ({ nombre: x.nombre, ...cincoNumeros(x.valores) }));
  const esc = escala(resumenes.flatMap((r) => [r.min, r.max]), { conCero: false });
  const izq = 46;
  const der = ancho - 10;
  const arr = 14;
  const h = alto - arr - 26;
  const banda = (der - izq) / resumenes.length;
  const yDe = (v) => arr + (1 - esc.y(v)) * h;
  const xDe = (i) => izq + banda * i + banda / 2;
  return (
    <svg width={ancho} height={alto} role="img" aria-label={g.titulo || 'Diagrama de caja'}>
      <EjeY esc={esc} alto={h} izq={izq} der={der} arr={arr} unidad={g.unidad} />
      {resumenes.map((r, i) => {
        const x = xDe(i);
        const w = Math.min(56, banda * 0.5);
        const color = COLORES[i % COLORES.length];
        return (
          <g
            key={r.nombre}
            className="mg-aparece"
            style={retraso(i, resumenes.length)}
            onPointerEnter={() => setGlobo({ x, y: yDe(r.max), titulo: r.nombre, filas: [['Máximo', r.max], ['Q3', r.q3], ['Mediana', r.mediana], ['Q1', r.q1], ['Mínimo', r.min]].map(([nombre, v]) => ({ nombre, valor: formatear(v, g.unidad) })) })}
            onPointerLeave={soloMouse(() => setGlobo(null))}
          >
            <line x1={x} x2={x} y1={yDe(r.max)} y2={yDe(r.min)} stroke={color} strokeWidth={1.5} />
            <line x1={x - w / 4} x2={x + w / 4} y1={yDe(r.max)} y2={yDe(r.max)} stroke={color} strokeWidth={1.5} />
            <line x1={x - w / 4} x2={x + w / 4} y1={yDe(r.min)} y2={yDe(r.min)} stroke={color} strokeWidth={1.5} />
            <rect x={x - w / 2} y={yDe(r.q3)} width={w} height={Math.max(1, yDe(r.q1) - yDe(r.q3))} rx={3} fill={color} fillOpacity={0.3} stroke={color} strokeWidth={1.5} />
            <line x1={x - w / 2} x2={x + w / 2} y1={yDe(r.mediana)} y2={yDe(r.mediana)} stroke={color} strokeWidth={2.5} />
            <rect x={x - banda / 2} y={arr} width={banda} height={h} fill="transparent" />
          </g>
        );
      })}
      <EtiquetasX categorias={resumenes.map((r) => r.nombre)} xDe={xDe} y={alto - 8} ancho={der - izq} />
    </svg>
  );
}

/** Pastel o anillo: partes de un total. Los arcos se dibujan con trazos de círculo (animables). */
function Pastel({ g, ancho, alto, anillo = false, setGlobo }) {
  const partes = porciones(g.categorias, g.series[0].valores);
  const total = g.series[0].valores.reduce((a, b) => a + Math.max(0, b), 0);
  const lado = Math.min(alto, ancho < 420 ? ancho : ancho * 0.55);
  const r = lado / 2 - 8;
  const grosor = anillo ? r * 0.38 : r;
  const radio = r - grosor / 2;
  const cx = lado / 2;
  const cy = lado / 2;
  const [activa, setActiva] = useState(null);
  return (
    <div className={`flex items-center gap-4 ${ancho < 420 ? 'flex-col' : ''}`}>
      <svg width={lado} height={lado} role="img" aria-label={g.titulo || 'Gráfica circular'} className="shrink-0">
        <g transform={`rotate(-90 ${cx} ${cy})`}>
          {partes.map((p, i) => (
            <circle
              key={p.label}
              cx={cx}
              cy={cy}
              r={radio}
              fill="none"
              stroke={COLORES[i % COLORES.length]}
              strokeWidth={activa === i ? grosor + 6 : grosor}
              pathLength={100}
              strokeDasharray={`${Math.max(0, p.fraccion * 100 - (partes.length > 1 ? 0.4 : 0))} ${100}`}
              strokeDashoffset={-p.inicio * 100}
              className="mg-arco transition-[stroke-width]"
              style={retraso(i, partes.length)}
              onPointerEnter={() => {
                setActiva(i);
                setGlobo({ x: cx, y: cy - radio / 2, titulo: p.label, filas: [{ nombre: 'Valor', valor: formatear(p.valor, g.unidad) }, { nombre: 'Del total', valor: `${(p.fraccion * 100).toFixed(1)} %` }] });
              }}
              onPointerLeave={soloMouse(() => {
                setActiva(null);
                setGlobo(null);
              })}
            />
          ))}
        </g>
        {anillo && (
          <g className="mg-aparece">
            <text x={cx} y={cy + 2} textAnchor="middle" className="fill-ink text-[20px] font-semibold">
              {activa != null ? `${(partes[activa].fraccion * 100).toFixed(0)} %` : formatear(total, g.unidad, { corto: true })}
            </text>
            <text x={cx} y={cy + 18} textAnchor="middle" className="fill-ink-faint text-[10.5px]">
              {activa != null ? recorta(partes[activa].label, 18) : 'Total'}
            </text>
          </g>
        )}
      </svg>
      <ul className="min-w-0 flex-1 space-y-1 text-[12px]">
        {partes.map((p, i) => (
          <li key={p.label} className={`flex items-center gap-2 rounded px-1 ${activa === i ? 'bg-white/[0.06]' : ''}`} onPointerEnter={() => setActiva(i)} onPointerLeave={() => setActiva(null)}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: COLORES[i % COLORES.length] }} />
            <span className="min-w-0 flex-1 truncate text-ink-muted" title={p.label}>{p.label}</span>
            <span className="tabular-nums text-ink">{formatear(p.valor, g.unidad, { corto: true })}</span>
            <span className="w-12 text-right tabular-nums text-ink-faint">{(p.fraccion * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Embudo: cuántos pasan de una etapa a la siguiente (leads → citas → ventas). */
function Embudo({ g, ancho }) {
  const v = g.series[0].valores;
  const max = Math.max(1, ...v);
  const fila = 38;
  return (
    <div className="space-y-1" style={{ width: ancho }}>
      {g.categorias.map((cat, i) => {
        const pct = Math.max(4, (Math.max(0, v[i]) / max) * 100);
        const conv = i > 0 && v[i - 1] > 0 ? (v[i] / v[i - 1]) * 100 : null;
        return (
          <div key={`${cat}-${i}`} className="relative flex items-center justify-center" style={{ height: fila }}>
            <div className="mg-crece-centro absolute inset-y-0 rounded-md" style={{ width: `${pct}%`, background: COLORES[i % COLORES.length], opacity: 0.9, ...retraso(i, g.categorias.length) }} />
            <span className="relative z-[1] truncate px-2 text-[12.5px] font-semibold text-white" style={{ textShadow: '0 1px 3px rgba(7,14,29,0.95), 0 0 8px rgba(7,14,29,0.7)' }}>
              {cat} · {formatear(v[i], g.unidad, { corto: true })}
            </span>
            {conv != null && <span className="absolute right-0 z-[1] text-[10.5px] text-ink-muted">{conv.toFixed(0)}%</span>}
          </div>
        );
      })}
    </div>
  );
}

/** Avance contra meta: progreso radial, medidor (media luna) o barra. */
function Progreso({ g, forma, ancho }) {
  const frac = Math.max(0, Math.min(1, g.valor / (g.meta || 1)));
  const pct = (g.valor / (g.meta || 1)) * 100;
  const color = frac >= 1 ? '#4ADE80' : frac >= 0.6 ? COLORES[0] : frac >= 0.3 ? '#FFD11A' : '#F87171';
  const etiqueta = (
    <>
      <span className="text-[26px] font-semibold tabular-nums text-ink">{pct.toLocaleString('es-MX', { maximumFractionDigits: 0 })} %</span>
      <span className="text-[12px] text-ink-muted">{formatear(g.valor, g.unidad)} de {formatear(g.meta, g.unidad)}</span>
    </>
  );
  if (forma === 'barra_progreso') {
    return (
      <div style={{ width: Math.min(ancho, 520) }}>
        <div className="flex items-baseline justify-between gap-2">{etiqueta}</div>
        <div className="mt-2 h-4 overflow-hidden rounded-full bg-navy-800">
          <div className="mg-crece-x h-full rounded-full" style={{ width: `${frac * 100}%`, background: color }} />
        </div>
      </div>
    );
  }
  const lado = Math.min(ancho, 220);
  const r = lado / 2 - 14;
  const c = lado / 2;
  if (forma === 'medidor') {
    // Media luna: el arco de fondo es la mitad del círculo.
    const aguja = -90 + frac * 180;
    return (
      <div className="flex flex-col items-center">
        <svg width={lado} height={lado / 2 + 18} role="img" aria-label={g.titulo || 'Medidor'}>
          <g transform={`rotate(180 ${c} ${c})`}>
            <circle cx={c} cy={c} r={r} fill="none" stroke="#13233F" strokeWidth={18} pathLength={200} strokeDasharray="100 200" />
            <circle cx={c} cy={c} r={r} fill="none" stroke={color} strokeWidth={18} pathLength={200} strokeDasharray={`${frac * 100} 200`} className="mg-arco" strokeLinecap="round" />
          </g>
          <g className="mg-aguja" style={{ '--mg-giro': `${aguja}deg`, transformOrigin: `${c}px ${c}px` }}>
            <line x1={c} y1={c} x2={c} y2={c - r + 14} stroke="#F8FAFC" strokeWidth={3} strokeLinecap="round" />
          </g>
          <circle cx={c} cy={c} r={6} fill="#F8FAFC" />
        </svg>
        <div className="-mt-1 flex flex-col items-center">{etiqueta}</div>
      </div>
    );
  }
  return (
    <div className="relative grid place-items-center" style={{ width: lado, height: lado }}>
      <svg width={lado} height={lado} className="absolute inset-0" role="img" aria-label={g.titulo || 'Progreso'}>
        <g transform={`rotate(-90 ${c} ${c})`}>
          <circle cx={c} cy={c} r={r} fill="none" stroke="#13233F" strokeWidth={16} />
          <circle cx={c} cy={c} r={r} fill="none" stroke={color} strokeWidth={16} pathLength={100} strokeDasharray={`${frac * 100} 100`} strokeLinecap="round" className="mg-arco" />
        </g>
      </svg>
      <div className="mg-aparece relative flex flex-col items-center">{etiqueta}</div>
    </div>
  );
}

/** La gráfica dibujada (sin marco), en la forma pedida. */
function Dibujo({ g, forma, ancho, alto, ocultas, valores, setGlobo }) {
  if (ancho < 40) return null;
  const props = { g, ancho, alto, ocultas, valores, setGlobo };
  switch (forma) {
    case 'barras':
      return <Barras {...props} />;
    case 'barras_apiladas':
      return <Barras {...props} apiladas />;
    case 'barras_horizontales':
      return <BarrasH {...props} />;
    case 'lineal':
      return <Lineas {...props} />;
    case 'area':
      return <Lineas {...props} area />;
    case 'circular':
      return <Pastel {...props} />;
    case 'anillo':
      return <Pastel {...props} anillo />;
    case 'embudo':
      return <Embudo {...props} />;
    case 'dispersion':
      return <Dispersion {...props} />;
    case 'caja':
      return <Caja {...props} />;
    case 'histograma': {
      const grupos = histograma(g.valores);
      const gh = {
        ...g,
        categorias: grupos.map((x) => `${formatear(x.desde, '', { corto: true })}–${formatear(x.hasta, '', { corto: true })}`),
        series: [{ nombre: 'Cuántos', valores: grupos.map((x) => x.cuenta) }],
        unidad: '',
      };
      return <Barras {...props} g={gh} pegadas />;
    }
    case 'progreso_radial':
    case 'medidor':
    case 'barra_progreso':
      return <Progreso g={g} forma={forma} ancho={ancho} />;
    default:
      return null;
  }
}

const conSeries = (forma) => ['barras', 'barras_apiladas', 'barras_horizontales', 'lineal', 'area'].includes(forma);

/** Cambio de la primera a la última categoría (solo si el eje es tiempo o hay orden). */
function Tendencia({ g }) {
  if (!g.series || g.series.length !== 1 || !['lineal', 'area', 'barras'].includes(g.forma) || !esTiempo(g.categorias)) return null;
  const t = tendencia(g.series[0].valores);
  if (t == null || !Number.isFinite(t)) return null;
  const sube = t >= 0;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${sube ? 'bg-state-success/15 text-state-success' : 'bg-state-danger/15 text-state-danger'}`}>
      {sube ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {sube ? '+' : ''}{t.toFixed(0)} %
    </span>
  );
}

function Leyenda({ g, ocultas, alternar }) {
  if (!g.series || g.series.length < 2) return null;
  return (
    <div className="mb-1.5 flex flex-wrap gap-1.5">
      {g.series.map((s, i) => (
        <button
          key={s.nombre}
          type="button"
          onClick={() => alternar(i)}
          aria-pressed={!ocultas.has(i)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] transition ${ocultas.has(i) ? 'border-white/[0.06] text-ink-faint line-through' : 'border-white/10 text-ink-muted hover:text-ink'}`}
        >
          <span className="h-2 w-2 rounded-full" style={{ background: ocultas.has(i) ? '#334155' : COLORES[i % COLORES.length] }} />
          {s.nombre}
        </button>
      ))}
    </div>
  );
}

/** Lienzo: mide el ancho, dibuja y pone el globo encima. */
function Lienzo({ g, forma, alto, ocultas, valores }) {
  const ref = useRef(null);
  const ancho = useAncho(ref);
  const [globo, setGlobo] = useState(null);
  return (
    <div ref={ref} className="relative w-full select-none" onPointerLeave={soloMouse(() => setGlobo(null))}>
      {/* key: al cambiar de forma o de series se vuelve a animar */}
      <div key={`${forma}-${[...ocultas].join(',')}`}>
        <Dibujo g={g} forma={forma} ancho={ancho} alto={alto} ocultas={ocultas} valores={valores} setGlobo={setGlobo} />
      </div>
      <Globo globo={globo} />
    </div>
  );
}

function useOcultas() {
  const [ocultas, setOcultas] = useState(() => new Set());
  const alternar = (i) =>
    setOcultas((a) => {
      const n = new Set(a);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
  return [ocultas, alternar];
}

/** Tabla con los datos de la gráfica (vista «Datos» de la ventana). */
function TablaDatos({ g }) {
  const [cab, ...cuerpo] = filasDatos(g);
  return (
    <div className="max-h-[60vh] overflow-auto rounded-lg border border-white/[0.08]">
      <table className="w-full border-collapse text-[12.5px]">
        <thead className="sticky top-0 bg-navy-900">
          <tr>{cab.map((c, i) => <th key={i} className={`px-2.5 py-1.5 font-semibold text-ink-muted ${i ? 'text-right' : 'text-left'}`}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {cuerpo.map((f, r) => (
            <tr key={r} className="border-t border-white/[0.06]">
              {f.map((v, i) => (
                <td key={i} className={`px-2.5 py-1.5 text-ink ${typeof v === 'number' ? 'text-right tabular-nums' : ''}`}>
                  {typeof v === 'number' ? formatear(v, g.valores || g.puntos ? '' : g.unidad) : v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const nombreArchivo = (g) => (g.titulo || 'grafica-marga').replace(/[^\w\- áéíóúñ]/gi, '').trim() || 'grafica';

/**
 * Ventana de la gráfica (como un artifact): grande, para revisarla con calma. Se puede cambiar de
 * gráfica entre las que le quedan a los datos, prender y apagar series, mostrar valores, ver la tabla
 * y descargar PNG o CSV. Esc o la X la cierran.
 */
export function VentanaGrafica({ grafica, onClose }) {
  const [forma, setForma] = useState(grafica.forma);
  const [ocultas, alternar] = useOcultas();
  const [valores, setValores] = useState(true);
  const [datos, setDatos] = useState(false);
  const [bajando, setBajando] = useState(false);
  const lienzoRef = useRef(null);
  const compatibles = useMemo(() => formasCompatibles(grafica), [grafica]);
  const g = { ...grafica, forma };

  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.style.overflow = antes;
    };
  }, [onClose]);

  async function png() {
    if (!lienzoRef.current) return;
    setBajando(true);
    try {
      const { default: html2canvas } = await import('html2canvas');
      const lienzo = await html2canvas(lienzoRef.current, { backgroundColor: '#0D1930', scale: 2 });
      lienzo.toBlob((b) => b && saveBlob(b, `${nombreArchivo(g)}.png`));
    } finally {
      setBajando(false);
    }
  }
  const csv = () => saveBlob(new Blob([graficaACsv(g)], { type: 'text/csv;charset=utf-8' }), `${nombreArchivo(g)}.csv`);

  const boton = 'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] transition';
  // En un portal: el panel de Marga se desliza con transform y atraparía a un `fixed` dentro.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={g.titulo || 'Gráfica'} className="fixed inset-0 z-[70] flex items-stretch justify-center bg-black/75 sm:items-center sm:p-6" onClick={onClose}>
      <div className="mg-ventana flex w-full max-w-5xl flex-col overflow-hidden bg-navy-800 sm:rounded-2xl sm:border sm:border-white/10 sm:shadow-2xl" style={{ maxHeight: '100dvh' }} onClick={(e) => e.stopPropagation()}>
        <header className="flex items-start gap-3 border-b border-white/[0.08] px-4 py-3" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
          <BarChart3 size={18} className="mt-0.5 shrink-0 text-sky2" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-ink">{g.titulo || 'Gráfica'}</p>
            {g.subtitulo && <p className="truncate text-[12px] text-ink-muted">{g.subtitulo}</p>}
          </div>
          <Tendencia g={g} />
          <button onClick={onClose} aria-label="Cerrar" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-navy-700 text-ink hover:bg-navy-600">
            <X size={18} />
          </button>
        </header>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.06] px-4 py-2">
          {compatibles.length > 1 && (
            <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Tipo de gráfica">
              {compatibles.map((f) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={forma === f && !datos}
                  onClick={() => {
                    setForma(f);
                    setDatos(false);
                  }}
                  className={`${boton} ${forma === f && !datos ? 'border-sky2/60 bg-sky2/15 text-ink' : 'border-white/[0.08] text-ink-muted hover:text-ink'}`}
                >
                  {FORMAS[f]}
                </button>
              ))}
            </div>
          )}
          <span className="flex-1" />
          <button type="button" onClick={() => setValores((v) => !v)} aria-pressed={valores} className={`${boton} ${valores ? 'border-gold/50 text-ink' : 'border-white/[0.08] text-ink-muted'}`}>
            <Tag size={13} /> Valores
          </button>
          <button type="button" onClick={() => setDatos((v) => !v)} aria-pressed={datos} className={`${boton} ${datos ? 'border-gold/50 text-ink' : 'border-white/[0.08] text-ink-muted'}`}>
            <Table2 size={13} /> Datos
          </button>
          <button type="button" onClick={png} disabled={bajando || datos} className={`${boton} border-white/[0.08] text-ink-muted hover:text-ink disabled:opacity-50`}>
            <ImagenIcono size={13} /> {bajando ? 'Guardando…' : 'PNG'}
          </button>
          <button type="button" onClick={csv} className={`${boton} border-white/[0.08] text-ink-muted hover:text-ink`}>
            <Download size={13} /> CSV
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
          {datos ? (
            <TablaDatos g={g} />
          ) : (
            <div ref={lienzoRef} className="bg-navy-800 p-1">
              {conSeries(forma) && <Leyenda g={g} ocultas={ocultas} alternar={alternar} />}
              <Lienzo g={g} forma={forma} alto={Math.min(460, Math.max(280, (globalThis.innerHeight ?? 700) * 0.5))} ocultas={ocultas} valores={valores} />
            </div>
          )}
          {g.nota && <p className="mt-3 text-[12.5px] text-ink-muted">{g.nota}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Gráfica dentro de la plática. Acepta un bloque ya limpio o uno viejo (`filas`), que se limpia aquí.
 * Tocar «Abrir» la lleva a la ventana grande.
 */
export default function GraficaMarga({ grafica }) {
  const g = useMemo(() => (grafica?.forma ? grafica : grafica ? normalizarGrafica({ ...grafica, tipo: 'grafica' }) : null), [grafica]);
  const [ocultas, alternar] = useOcultas();
  const [abierta, setAbierta] = useState(false);
  if (!g) return null;
  return (
    <figure className="mt-2 min-w-[240px] rounded-xl border border-white/[0.08] bg-navy-900/50 px-3 pb-2 pt-2.5">
      <div className="mb-1 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          {g.titulo && <p className="truncate text-[12.5px] font-semibold text-ink">{g.titulo}</p>}
          {g.subtitulo && <p className="truncate text-[11px] text-ink-muted">{g.subtitulo}</p>}
        </div>
        <Tendencia g={g} />
        <button
          type="button"
          onClick={() => setAbierta(true)}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-sky2-light hover:bg-white/[0.05]"
          title="Abrir en grande: cambiar de gráfica, ver datos, descargar"
        >
          <Maximize2 size={12} /> Abrir
        </button>
      </div>
      {conSeries(g.forma) && <Leyenda g={g} ocultas={ocultas} alternar={alternar} />}
      <Lienzo g={g} forma={g.forma} alto={210} ocultas={ocultas} valores={false} />
      {g.nota && <figcaption className="mt-1 text-[11.5px] text-ink-muted">{g.nota}</figcaption>}
      {abierta && <VentanaGrafica grafica={g} onClose={() => setAbierta(false)} />}
    </figure>
  );
}
