import { useMemo, useState } from 'react';
import {
  UserPlus,
  CheckCircle2,
  XCircle,
  TrendingUp,
  Info,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useData } from '../context/DataContext.jsx';
import { canViewAdminPanel, canViewPublicidad } from '../lib/permissions.js';
import { useUI } from '../context/UIContext.jsx';
import { AUTO_TRANSITIONS, sellerColor, UNASSIGNED_COLOR } from '../lib/constants.js';
import { fromDateInput, toDateInput, formatDate, formatDateTime, formatMXN } from '../lib/format.js';
import { mesVenta, periodoPorClave, etiquetaMes } from '../lib/comisiones.js';
import {
  UNASSIGNED_KEY,
  sellerLabel,
  presentSellers,
  resolveRange,
  sellerStats,
  totals as sumTotals,
  stageFunnel,
  rejectionNotes,
  authorizationStats,
  cotizacionStats,
  startOfThisWeek,
  endOfThisWeek,
  dineroDelPeriodo,
} from '../lib/analytics.js';
import Card from '../components/ui/Card.jsx';
import Button from '../components/ui/Button.jsx';
import { CamposFechas, Ficha, FichaFechas, GrupoFichas, useAbierto } from '../components/ui/Filtros.jsx';
import Avatar from '../components/ui/Avatar.jsx';
import PublicidadView from './PublicidadView.jsx';
import AlexIAView from './AlexIAView.jsx';
import HBarChart from '../components/charts/HBarChart.jsx';
import PeriodosColumnas from '../components/charts/PeriodosColumnas.jsx';
import TiempoEnEtapa from '../components/charts/TiempoEnEtapa.jsx';
import CreditosPorEtapa from '../components/charts/CreditosPorEtapa.jsx';
import BarraPartes from '../components/charts/BarraPartes.jsx';
import {
  creditosPorEtapa, DIAS_LIMITE, detenidos, motivosCancelacion, periodosComparables, resultadoCitas, tiempoEnEtapa,
} from '../lib/panel.js';
import ReglasPagoCard from '../components/admin/ReglasPagoCard.jsx';
import MesesVentaCard from '../components/admin/MesesVentaCard.jsx';

const DAY = 86_400_000;

/** Quick ranges, as [desde, hasta] values for the date inputs. */
function quickRange(id, config) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (id === 'hoy') return [today, today];
  // Lunes a domingo: los pagos caen en viernes, así que cortar en "hoy"
  // dejaba los KPIs de dinero en $0 de lunes a jueves.
  if (id === 'semana_actual') return [startOfThisWeek(), endOfThisWeek()];
  if (id === 'semana') return [today - 6 * DAY, today];
  if (id === 'mes') {
    // "Este mes" = el mes de venta en curso que registró el admin (abajo, en
    // Meses de venta); si no hay uno que cubra hoy, el mes de calendario.
    const periodo = periodoPorClave(mesVenta(now.getTime(), config), config);
    if (periodo && periodo.inicio <= today && today <= periodo.fin) return [periodo.inicio, periodo.fin];
    return [new Date(now.getFullYear(), now.getMonth(), 1).getTime(), today];
  }
  if (id === 'trimestre') return [new Date(now.getFullYear(), now.getMonth() - 2, 1).getTime(), today];
  return [null, null]; // 'todo'
}

const QUICK = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'semana_actual', label: 'Esta semana' },
  { id: 'semana', label: '7 días' },
  { id: 'mes', label: 'Este mes' },
  { id: 'trimestre', label: '3 meses' },
  { id: 'todo', label: 'Todo' },
];

function Section({ title, hint, children, right }) {
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
          {hint && <p className="text-2xs text-ink-faint">{hint}</p>}
        </div>
        {right}
      </div>
      {children}
    </Card>
  );
}

export default function AdminPanelView() {
  const { role } = useAuth();
  const {
    clients,
    citas,
    buroAutorizaciones,
    comisiones,
    cotizaciones,
    configComisiones,
    sellerColors,
    sellerAvatars,
    teamUsernames,
    promotorUsernames,
    dinamoPorFolio,
  } = useData();
  // Abre en el mes de venta en curso, el mismo corte que la sección Comisiones.
  const [desde, setDesde] = useState(() => toDateInput(quickRange('mes', configComisiones)[0]));
  const [hasta, setHasta] = useState(() => toDateInput(quickRange('mes', configComisiones)[1]));
  // Empty selection means "todo el equipo".
  const [selected, setSelected] = useState([]);
  // '' significa "todos los promotores".
  const [promotorSel, setPromotorSel] = useState('');
  // Pestaña del panel: ventas y equipo, publicidad y agencia, o Alex IA (estas dos, solo admin).
  const [pestana, setPestana] = useState('ventas');
  const [todasNotas, setTodasNotas] = useState(false);
  const { goToSection, openEditClient } = useUI();
  const [fechasAbiertas, alternarFechas] = useAbierto();

  // Everyone who appears in the data, plus registered users with no activity
  // yet, so a new vendedor is filterable from day one. El bucket "Sin asignar"
  // se omite: el dueño del negocio pidió que no aparezca en ningún lado.
  const sellers = useMemo(() => {
    const fromData = presentSellers(clients, citas, { incluirSinAsignar: false });
    const merged = new Set(fromData);
    for (const name of teamUsernames) merged.add(name);
    return [...merged].sort((a, b) => a.localeCompare(b));
  }, [clients, citas, teamUsernames]);

  const colorOf = (key) =>
    key === UNASSIGNED_KEY ? UNASSIGNED_COLOR : sellerColor(key, sellerColors);
  // The unassigned bucket is not a person, so it never carries a picture.
  const avatarOf = (key) => (key === UNASSIGNED_KEY ? '' : sellerAvatars[key]);

  const { from, to } = useMemo(
    () => resolveRange(fromDateInput(desde), fromDateInput(hasta), clients, citas),
    [desde, hasta, clients, citas],
  );

  // Clientes recortados por el promotor encargado, antes de alimentar
  // cualquier estadística que dependa de la cartera.
  const clientesFiltrados = useMemo(
    () =>
      promotorSel ? clients.filter((c) => c.promotorEncargado === promotorSel) : clients,
    [clients, promotorSel],
  );

  const rows = useMemo(
    () => sellerStats(clientesFiltrados, citas, from, to, selected.length ? selected : sellers),
    [clientesFiltrados, citas, from, to, selected, sellers],
  );
  const totals = useMemo(() => sumTotals(rows), [rows]);

  const activeSellers = selected.length ? selected : sellers;
  const funnel = useMemo(
    () => stageFunnel(clientesFiltrados, activeSellers),
    [clientesFiltrados, activeSellers],
  );
  const rechazos = useMemo(
    () => rejectionNotes(clientesFiltrados, from, to, activeSellers),
    [clientesFiltrados, from, to, activeSellers],
  );

  // Autorizaciones generadas con el Buró Automático — mismo from/to/selected
  // que el resto de la vista, sin UI de filtro propia.
  const autorizacionCounts = useMemo(
    () => authorizationStats(buroAutorizaciones, from, to, selected),
    [buroAutorizaciones, from, to, selected],
  );
  const totalAutorizaciones = useMemo(
    () => [...autorizacionCounts.values()].reduce((a, b) => a + b, 0),
    [autorizacionCounts],
  );

  // Cotizaciones generadas — misma forma que autorizacionCounts.
  const cotizacionCounts = useMemo(
    () => cotizacionStats(cotizaciones, from, to, selected),
    [cotizaciones, from, to, selected],
  );
  const totalCotizaciones = useMemo(
    () => [...cotizacionCounts.values()].reduce((a, b) => a + b, 0),
    [cotizacionCounts],
  );

  // KPIs de dinero: ventas facturadas en el periodo, con los mismos filtros de
  // vendedor y promotor que el resto del panel.
  const dinero = useMemo(
    () =>
      dineroDelPeriodo(comisiones, {
        desde: fromDateInput(desde),
        hasta: fromDateInput(hasta),
        vendedores: selected,
        promotor: promotorSel,
      }),
    [comisiones, desde, hasta, selected, promotorSel],
  );

  // El periodo elegido junto a los anteriores de su mismo tamaño.
  const periodos = useMemo(
    () =>
      periodosComparables({ from, to, config: configComisiones }).map((p) => ({
        ...p,
        ...sumTotals(sellerStats(clientesFiltrados, [], p.from, p.to, activeSellers)),
      })),
    [from, to, configComisiones, clientesFiltrados, activeSellers],
  );
  const medida = (campo) => periodos.map((p) => ({ ...p, valor: p[campo] }));
  const tiempos = useMemo(() => tiempoEnEtapa(clientesFiltrados, activeSellers), [clientesFiltrados, activeSellers]);
  const parados = useMemo(() => detenidos(tiempos, dinamoPorFolio), [tiempos, dinamoPorFolio]);
  const creditos = useMemo(() => Object.values(dinamoPorFolio ?? {}), [dinamoPorFolio]);
  const resCitas = useMemo(() => resultadoCitas(citas, from, to, selected.length ? selected : sellers), [citas, from, to, selected, sellers]);
  const motivos = useMemo(() => motivosCancelacion(clientesFiltrados, from, to, activeSellers), [clientesFiltrados, from, to, activeSellers]);

  if (!canViewAdminPanel(role)) {
    return (
      <p className="px-2 py-16 text-center text-sm text-ink-faint">
        Solo los administradores pueden abrir el Panel ADMIN.
      </p>
    );
  }

  function toggleSeller(key) {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  function elegirPeriodo(p) {
    // El mes en curso es la ficha «este mes», que llega solo hasta hoy.
    if (p.enCurso && p.clave === mesVenta(Date.now(), configComisiones)) return applyQuick('mes');
    setDesde(toDateInput(p.from));
    setHasta(toDateInput(p.to));
  }

  function applyQuick(id) {
    const [d, h] = quickRange(id, configComisiones);
    setDesde(d ? toDateInput(d) : '');
    setHasta(h ? toDateInput(h) : '');
  }

  // Periodo rápido que coincide con las fechas puestas (para marcar su ficha).
  const rapido = QUICK.find((q) => {
    const [d, h] = quickRange(q.id, configComisiones);
    return (d ? toDateInput(d) : '') === desde && (h ? toDateInput(h) : '') === hasta;
  })?.id;
  // Las columnas que solo reenvían a otra sección siempre están vacías.
  const etapas = funnel.filter((f) => !AUTO_TRANSITIONS[f.id]);
  const etapaMayor = etapas.reduce((m, f) => (f.count > (m?.count ?? 0) ? f : m), null);
  const maxRegistros = Math.max(1, ...rows.map((r) => r.registros));

  const pestanas = (
    <div className="flex items-center gap-4 overflow-x-auto border-b border-white/[0.08]">
      {[
        ['ventas', 'Ventas y equipo'],
        ...(canViewPublicidad(role) ? [['publicidad', 'Publicidad y agencia'], ['alex', 'Alex IA']] : []),
      ].map(([id, label]) => (
        <button
          key={id}
          onClick={() => setPestana(id)}
          aria-current={pestana === id ? 'page' : undefined}
          className={`-mb-px whitespace-nowrap border-b-2 px-0.5 py-2.5 text-sm tactil:min-h-[44px] tactil:min-w-[44px] font-semibold transition ${
            pestana === id ? 'border-gold text-ink' : 'border-transparent text-ink-faint hover:text-ink-muted'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  if (pestana === 'alex' && canViewPublicidad(role)) {
    return (
      <div className="h-full overflow-y-auto px-3 py-3 sm:px-6 md:py-5">
        <div className="mx-auto max-w-6xl space-y-3.5">
          {pestanas}
          <AlexIAView />
        </div>
      </div>
    );
  }

  if (pestana === 'publicidad' && canViewPublicidad(role)) {
    return (
      <div className="h-full overflow-y-auto px-3 py-3 sm:px-6 md:py-5">
        <div className="mx-auto max-w-6xl space-y-3.5">
          {pestanas}
          <PublicidadView />
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto px-3 py-3 sm:px-6 md:py-5">
      <div className="mx-auto max-w-6xl space-y-3.5">
        {pestanas}
        {/* ---------------- Filtros: un renglón por filtro ---------------- */}
        <Card className="space-y-2.5 px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <GrupoFichas etiqueta="Periodo">
              {QUICK.map((q) => (
                <Ficha key={q.id} activa={rapido === q.id} onClick={() => applyQuick(q.id)}>
                  {q.id === 'mes' ? etiquetaMes(mesVenta(Date.now(), configComisiones)) : q.label}
                </Ficha>
              ))}
              <FichaFechas desde={rapido ? '' : desde} hasta={rapido ? '' : hasta} abierta={fechasAbiertas} onAbrir={alternarFechas} onLimpiar={() => applyQuick('todo')} />
            </GrupoFichas>
            <span className="ml-auto text-xs text-ink-faint">{formatDate(from)} – {formatDate(to)}</span>
          </div>
          {fechasAbiertas && <CamposFechas desde={desde} hasta={hasta} onDesde={setDesde} onHasta={setHasta} etiquetas={['Inicio', 'Fin']} />}
          <div className="flex flex-wrap gap-x-6 gap-y-2.5">
            <GrupoFichas etiqueta="Vendedor">
              <Ficha activa={selected.length === 0} onClick={() => setSelected([])}>Todo el equipo</Ficha>
              {sellers.map((key) => (
                <Ficha key={key} activa={selected.includes(key)} color={colorOf(key)} onClick={() => toggleSeller(key)}>{sellerLabel(key)}</Ficha>
              ))}
            </GrupoFichas>
            {promotorUsernames.length > 0 && (
              <GrupoFichas etiqueta="Promotor">
                <Ficha activa={promotorSel === ''} onClick={() => setPromotorSel('')}>Todos</Ficha>
                {promotorUsernames.map((name) => (
                  <Ficha key={name} activa={promotorSel === name} color={sellerColor(name, sellerColors)} onClick={() => setPromotorSel(promotorSel === name ? '' : name)}>{name}</Ficha>
                ))}
              </GrupoFichas>
            )}
          </div>
        </Card>

        {/* ---------------- El periodo contra los anteriores ---------------- */}
        <Section
          title={periodos.filter((p) => p.actual).length === 1 ? 'Este periodo contra los anteriores' : 'Mes por mes (últimos seis)'}
          hint="Toca una columna para ver el Panel en ese periodo."
        >
          <div className="grid gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-4">
            <PeriodosColumnas titulo="Prospectos registrados" icon={UserPlus} color="rgb(var(--cielo))" total={totals.registros} nota="en el periodo" periodos={medida('registros')} onElegir={elegirPeriodo} />
            <PeriodosColumnas titulo="Ventas concretadas" icon={CheckCircle2} color="rgb(var(--ok))" total={totals.ventas} nota="por fecha de entrega" periodos={medida('ventas')} onElegir={elegirPeriodo} />
            <PeriodosColumnas titulo="Cancelados" icon={XCircle} color="rgb(var(--mal))" total={totals.cancelados} nota="en el periodo" periodos={medida('cancelados')} onElegir={elegirPeriodo} />
            <div>
              <p className="flex items-center gap-2 text-xs text-ink-muted"><TrendingUp size={14} className="text-gold" />Conversión</p>
              <p className="mt-1 font-head text-dato font-extrabold leading-tight tabular-nums text-ink">{totals.ventas} de {totals.registros}</p>
              <div className="mt-3 h-2.5 rounded bg-white/10" role="img" aria-label={`Conversión ${totals.conversion.toFixed(1)} %`}>
                <div className="h-full rounded bg-gold" style={{ width: `${Math.min(100, totals.conversion)}%` }} />
              </div>
              <p className="mt-2 text-xs text-ink-muted">
                {totals.conversion.toFixed(1)}% de ventas y {totals.cancelacion.toFixed(1)}% de cancelados, sobre los registros del mismo periodo.
              </p>
            </div>
          </div>
        </Section>

        {/* ---------------- Tiempo en etapa ---------------- */}
        <Section
          title="Cuánto lleva cada cliente en su etapa"
          hint={`Cada punto es un cliente, hoy. En naranja, los que pasaron la línea: ${DIAS_LIMITE.procesos} días en Procesos y ${DIAS_LIMITE.prospectos} en Prospectos.`}
          right={<span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-2xs text-ink-faint" title="Muestra dónde están las tarjetas hoy, sin filtrar por fechas."><Info size={12} /> Sin filtro de fecha</span>}
        >
          <div className="grid gap-x-8 gap-y-5 lg:grid-cols-[1.6fr_1fr]">
            <div className="space-y-5">
              <TiempoEnEtapa titulo="Procesos" filas={tiempos.filter((f) => f.section === 'procesos')} onAbrir={openEditClient} />
              <TiempoEnEtapa titulo="Prospectos" filas={tiempos.filter((f) => f.section === 'prospectos')} onAbrir={openEditClient} />
            </div>
            <div>
              <p className="text-xs font-semibold text-ink-muted">Los más detenidos en Procesos</p>
              {parados.length === 0 ? (
                <p className="mt-2 text-xs text-ink-faint">Nadie pasa de {DIAS_LIMITE.procesos} días en su etapa.</p>
              ) : (
                <ul className="mt-1">
                  {parados.map((x) => (
                    <li key={x.client.id} className="border-b border-white/[0.08] last:border-0">
                      <button type="button" onClick={() => openEditClient(x.client)} className="grid w-full grid-cols-[1fr_auto] gap-x-3 py-2.5 text-left text-xs transition hover:bg-white/[0.04]">
                        <span className="min-w-0">
                          <b className="block truncate font-semibold text-ink">{x.nombre}</b>
                          <span className="block text-ink-muted">{x.etapa}</span>
                          {x.motivo && <span className="mt-0.5 line-clamp-2 text-ink-muted">{x.motivo}</span>}
                        </span>
                        <span className="text-right"><b className="block font-head text-lg font-bold leading-5 tabular-nums text-state-warning">{x.dias}</b><span className="text-2xs text-ink-faint">días</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {etapaMayor && etapaMayor.count > 0 && (
                <p className="mt-3 text-xs text-ink-muted">
                  Donde más se acumula: <b className="text-ink">{etapaMayor.label}</b> ({etapaMayor.count} {etapaMayor.count === 1 ? 'cliente' : 'clientes'})
                </p>
              )}
            </div>
          </div>
        </Section>

        {/* ---------------- Créditos en Dinamo ---------------- */}
        {creditos.length > 0 && (
          <Section
            title="Dónde se atoran los créditos en Dinamo"
            hint={`Un cuadro por crédito leído: ${creditos.length} en total, ${creditos.filter((c) => !c.desaparecido).length} siguen en la bandeja. Sin filtro de fecha.`}
          >
            <CreditosPorEtapa filas={creditosPorEtapa(creditos)} />
          </Section>
        )}

        {/* Cartera, buró y dinero en un renglón; las cifras de dinero llevan a Comisiones. */}
        <Card className="flex flex-wrap items-center gap-x-8 gap-y-3 px-4 py-3">
          {[
            ['Cartera activa', totals.enProceso],
            ['Autorizaciones (Buró)', totalAutorizaciones],
            ['Ventas facturadas', dinero.ventas],
            ['Ingreso total', formatMXN(dinero.ingreso)],
            ['Neto admin', formatMXN(dinero.neto)],
            ['Monto financiado', formatMXN(dinero.financiado)],
          ].map(([k, v]) => (
            <p key={k} className="text-xs text-ink-muted">{k}<span className="block font-head text-lg font-bold tabular-nums text-ink">{v}</span></p>
          ))}
          <Button variant="outline" size="sm" className="ml-auto" onClick={() => goToSection('comisiones')}>Abrir Comisiones <ChevronRight size={15} /></Button>
        </Card>

        {/* ---------------- Equipo ---------------- */}
        <Section title="Equipo" hint="Ordenado por ventas del periodo">
          {rows.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-faint">No hay vendedores que mostrar.</p>
          ) : (
            <>
              {/* Computadora: tabla con la barra de registros dentro de la celda. */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[700px] text-left text-xs tabular-nums">
                  <thead className="text-2xs text-ink-faint">
                    <tr className="border-b border-white/10">
                      <th className="py-2 pr-3 font-semibold">Vendedor</th>
                      <th className="py-2 pr-3 text-right font-semibold">Registros</th>
                      <th className="py-2 pr-3 text-right font-semibold">Ventas</th>
                      <th className="py-2 pr-3 text-right font-semibold">Conversión</th>
                      <th className="py-2 pr-3 text-right font-semibold">Cancelados</th>
                      <th className="py-2 pr-3 text-right font-semibold">Citas</th>
                      <th className="py-2 pr-3 text-right font-semibold">Cartera</th>
                      <th className="py-2 pr-3 text-right font-semibold">Autoriz.</th>
                      <th className="py-2 text-right font-semibold">Cotiz.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.key} className="border-b border-white/5">
                        <td className="py-2.5 pr-3">
                          <span className="flex items-center gap-2 font-semibold text-ink">
                            <Avatar photo={avatarOf(r.key)} name={r.label} color={colorOf(r.key)} size={24} />
                            {r.label}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="flex items-center justify-end gap-2">
                            <span className="flex w-28 justify-end">
                              <span
                                className="block h-2 min-w-[3px] rounded bg-sky2"
                                style={{ width: `${(r.registros / maxRegistros) * 100}%` }}
                              />
                            </span>
                            <b className="w-7 text-right text-ink">{r.registros}</b>
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-bold text-ink">{r.ventas}</td>
                        <td className="py-2.5 pr-3 text-right">
                          <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs font-semibold text-ink">
                            {r.ventas} de {r.registros}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-right text-ink-muted">{r.cancelados}</td>
                        <td className="py-2.5 pr-3 text-right text-ink-muted">
                          {r.citas}
                          <span className="text-ink-faint"> / {r.citasAsistieron}</span>
                        </td>
                        <td className="py-2.5 pr-3 text-right text-ink-muted">{r.enProceso}</td>
                        <td className="py-2.5 pr-3 text-right text-ink-muted">{autorizacionCounts.get(r.key) ?? 0}</td>
                        <td className="py-2.5 text-right text-ink-muted">{cotizacionCounts.get(r.key) ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="font-semibold text-ink">
                      <td className="py-2 pr-3">Total</td>
                      <td className="py-2 pr-3 text-right">{totals.registros}</td>
                      <td className="py-2 pr-3 text-right">{totals.ventas}</td>
                      <td className="py-2 pr-3 text-right">{totals.ventas} de {totals.registros}</td>
                      <td className="py-2 pr-3 text-right">{totals.cancelados}</td>
                      <td className="py-2 pr-3 text-right">
                        {totals.citas}
                        <span className="text-ink-faint"> / {totals.citasAsistieron}</span>
                      </td>
                      <td className="py-2 pr-3 text-right">{totals.enProceso}</td>
                      <td className="py-2 pr-3 text-right">{totalAutorizaciones}</td>
                      <td className="py-2 text-right">{totalCotizaciones}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Celular: una tarjeta por vendedor en lugar de una tabla ancha. */}
              <ul className="space-y-2 md:hidden">
                {rows.map((r) => (
                  <li key={r.key} className="rounded-xl bg-navy-700 px-3 py-2.5">
                    <div className="mb-2 flex items-center gap-2 font-semibold text-ink">
                      <Avatar photo={avatarOf(r.key)} name={r.label} color={colorOf(r.key)} size={24} />
                      <span className="min-w-0 flex-1 truncate">{r.label}</span>
                      <span className="rounded-full bg-navy-800 px-2 py-0.5 text-xs">{r.ventas} de {r.registros}</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1 tabular-nums">
                      {[
                        ['Registros', r.registros],
                        ['Ventas', r.ventas],
                        ['Cancel.', r.cancelados],
                        ['Citas', r.citas],
                      ].map(([k, v]) => (
                        <div key={k}>
                          <p className="text-2xs text-ink-faint">{k}</p>
                          <p className="font-head text-lg font-bold text-ink">{v}</p>
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 h-1.5 rounded bg-navy-800">
                      <div className="h-full rounded bg-sky2" style={{ width: `${(r.registros / maxRegistros) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-2xs text-ink-faint">
                Citas: agendadas / asistieron. La conversión compara las ventas entregadas contra los
                prospectos registrados en el mismo periodo. Autorizaciones cuenta llenados completos del
                Buró Automático.
              </p>
            </>
          )}
        </Section>

        {/* ---------------- Citas y asistencia ---------------- */}
        <Section
          title="Citas y asistencia"
          hint="Citas del periodo por fecha de la cita. El vendedor las confirma; tú o la promotora registran si el cliente fue."
        >
          <div className="mb-4">
            <BarraPartes
              etiqueta="Resultado de las citas"
              partes={[
                { id: 'si', label: 'Asistieron', valor: resCitas.asistio, clase: 'bg-state-success' },
                { id: 'nada', label: 'Pasaron sin registrar', valor: resCitas.sinRegistrar, clase: 'bg-ink-faint' },
                { id: 'no', label: 'No asistieron', valor: resCitas.noAsistio, clase: 'bg-state-danger' },
                { id: 'falta', label: 'Por venir', valor: resCitas.porVenir, clase: 'bg-sky2' },
              ]}
            />
            <p className="mt-3 text-xs text-ink-muted">
              {resCitas.total} citas en total: <b className="text-ink">{resCitas.alex}</b> agendadas por Alex y <b className="text-ink">{resCitas.confirmadas}</b> confirmadas.
              {resCitas.sinRegistrar > 0 && ' Las que pasaron sin registrar se cierran en Citas.'}
            </p>
          </div>
          {rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[460px] text-left text-xs tabular-nums">
                <thead className="text-2xs text-ink-faint">
                  <tr className="border-b border-white/10">
                    <th className="py-2 pr-3 font-semibold">Vendedor</th>
                    <th className="py-2 pr-3 text-right font-semibold">Citas</th>
                    <th className="py-2 pr-3 text-right font-semibold">De Alex</th>
                    <th className="py-2 pr-3 text-right font-semibold">Confirmadas</th>
                    <th className="py-2 pr-3 text-right font-semibold">Asistieron</th>
                    <th className="py-2 text-right font-semibold">No asistieron</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.key} className="border-b border-white/5">
                      <td className="py-2 pr-3 text-ink">{r.label}</td>
                      <td className="py-2 pr-3 text-right text-ink-muted">{r.citas}</td>
                      <td className="py-2 pr-3 text-right text-gold">{r.citasAlex}</td>
                      <td className="py-2 pr-3 text-right text-ink-muted">{r.citasConfirmadas}</td>
                      <td className="py-2 pr-3 text-right text-state-success">{r.citasAsistieron}</td>
                      <td className="py-2 text-right text-state-danger">{r.citasNoAsistieron}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold text-ink">
                    <td className="py-2 pr-3">Total</td>
                    <td className="py-2 pr-3 text-right">{totals.citas}</td>
                    <td className="py-2 pr-3 text-right">{totals.citasAlex}</td>
                    <td className="py-2 pr-3 text-right">{totals.citasConfirmadas}</td>
                    <td className="py-2 pr-3 text-right">{totals.citasAsistieron}</td>
                    <td className="py-2 text-right">{totals.citasNoAsistieron}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Section>

        {/* ---------------- Motivos de cancelación ---------------- */}
        <Section title="Motivos de cancelación" hint="El motivo se elige al cancelar; la nota sigue igual">
          <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
          <HBarChart rows={motivos.map((m) => ({ label: m.label, value: m.value, color: m.id === 'sin' ? 'rgb(var(--ink-faint))' : 'rgb(var(--mal))' }))} emptyText="Sin cancelaciones en el periodo." />
          <div>
          {rechazos.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-faint">
              Sin cancelaciones con nota en el periodo seleccionado.
            </p>
          ) : (
            <ul className="space-y-2">
              {rechazos.slice(0, todasNotas ? undefined : 4).map((c) => (
                <li key={c.id} className="rounded-lg bg-navy-900/50 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-x-2 text-2xs text-ink-faint">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: colorOf(c.createdBy || UNASSIGNED_KEY) }}
                    />
                    <span className="font-medium text-ink-muted">
                      {[c.firstName, c.lastName].filter(Boolean).join(' ') || 'Sin nombre'}
                    </span>
                    <span>· {c.createdBy || 'Sin asignar'}</span>
                    <span>· {formatDateTime(c.fechaCancelacion ?? c.updatedAt)}</span>
                  </div>
                  <p className="mt-0.5 whitespace-pre-line text-xs text-ink-muted">
                    {c.notasRechazo}
                  </p>
                </li>
              ))}
              {rechazos.length > 4 && (
                <li>
                  <Button variant="outline" size="sm" onClick={() => setTodasNotas(!todasNotas)}>
                    {todasNotas ? 'Ver menos' : `Ver las ${rechazos.length} notas`}
                  </Button>
                </li>
              )}
            </ul>
          )}
          </div>
          </div>
        </Section>

        {/* ---------------- Meses de venta (duración de las rachas) ---------------- */}
        <MesesVentaCard />

        {/* ---------------- Reglas de comisiones ---------------- */}
        <ReglasPagoCard />
      </div>
    </div>
  );
}
