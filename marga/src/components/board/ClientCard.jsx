import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  MoreVertical,
  Pencil,
  Ban,
  Trash2,
  Undo2,
  Bike,
  Clock,
  Hourglass,
  UserCheck,
  UserCog,
  StickyNote,
  Bot,
  BotOff,
  Flame,
  Snowflake,
  ChevronDown,
  ArrowRight,
} from 'lucide-react';
import { useData } from '../../context/DataContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useUI } from '../../context/UIContext.jsx';
import { etiquetaEsquema } from '../../lib/motos.js';
import {
  canDeleteClient,
  canDropTo,
  canEditClient,
  canRegistrarFacturacion,
} from '../../lib/permissions.js';
import { AUTO_TRANSITIONS, BOARD_COLUMNS, sellerColor } from '../../lib/constants.js';
import {
  fullName,
  regresoAColumna,
  mensajeEliminarCliente,
  comentariosDeTarjeta,
  llegadaAColumna,
} from '../../lib/clients.js';
import { formatDateTime } from '../../lib/format.js';
import {
  fotoDeTarjeta,
  atributosDe,
  caracteristicasDe,
  esDeAlex,
  indicadoresDe,
  vendedorAsignado,
} from '../../lib/alex.js';
import Checkbox from '../ui/Checkbox.jsx';
import CopyButton from '../ui/CopyButton.jsx';
import Avatar from '../ui/Avatar.jsx';
import EtapasDinamo from '../dinamo/EtapasDinamo.jsx';
import useMenuFlotante, { OpcionMenu } from '../ui/useMenuFlotante.jsx';
import { confirmar, mostrarError } from '../ui/Dialogo.jsx';
import { Contacto, RelojEspera } from './Seguimiento.jsx';
import { DIAS_LIMITE } from '../../lib/panel.js';

// Stops press events from bubbling to the drag sensors, so interactive controls
// (checkbox, menu) keep working without starting a drag. MouseSensor listens to
// mousedown and TouchSensor to touchstart, so all three streams must be stopped.
const stopPress = (e) => e.stopPropagation();
// Ícono y color de los indicadores pequeños de la cabecera (ver indicadoresDe):
// temperatura del lead y si el chat de Alex está activado.
export const INDICADOR = {
  caliente: { Icon: Flame, clase: 'text-calor' },
  tibio: { Icon: Flame, clase: 'text-gold' },
  frio: { Icon: Snowflake, clase: 'text-sky2-light' },
  activado: { Icon: Bot, clase: 'text-state-success' },
  desactivado: { Icon: BotOff, clase: 'text-ink-faint' },
};

// Color del chip de característica según su tono (ver caracteristicasDe).
export const TONO_CHIP = {
  info: 'bg-sky2/15 text-sky2-light',
  ok: 'bg-state-success/15 text-state-success',
  alerta: 'bg-state-warning/15 text-state-warning',
  neutro: 'bg-white/5 text-ink-muted',
};

const noDrag = { onPointerDown: stopPress, onMouseDown: stopPress, onTouchStart: stopPress };

// Etapa que se propone con un toque. Las columnas «No cumple requisitos» son un
// desvío, no un paso: nunca se proponen, y desde ellas se abre la lista (antes el
// botón tomaba la columna de al lado y mandaba a «No cumple» a quien ya tenía cita).
const DESVIOS = ['envio_docs_no_cumple', 'no_cumple'];
export function etapaSiguiente(columnas, stage) {
  const camino = columnas.filter((c) => !DESVIOS.includes(c.id));
  const i = camino.findIndex((c) => c.id === stage);
  return i >= 0 ? camino[i + 1] ?? null : null;
}

export function CardBody({ client, dragging = false }) {
  const {
    clients,
    updateClient,
    deleteClient,
    comisionesDeCliente,
    moveClient,
    applyBoardReorder,
    sellerColors,
    sellerAvatars,
    dinamoPorFolio,
  } = useData();
  const { user, role } = useAuth();
  const { openEditClient, openCancelClient, openFacturacion, avisar } = useUI();
  // La tarjeta muestra lo esencial; el resto (notas, resumen de Alex,
  // casillas) se abre al tocar la flecha.
  const [abierta, setAbierta] = useState(false);
  const menu = useMenuFlotante(224);
  const etapas = useMenuFlotante(270);

  const editable = canEditClient(role, client, user?.username);
  const deletable = canDeleteClient(role, client, user?.username);
  const hasMenu = editable || deletable;
  const inProcesos = client.section === 'procesos';
  const boardColumns = BOARD_COLUMNS[client.section] ?? [];
  const canMove = editable && canDropTo(role, client.section) && boardColumns.length > 1;
  const accent = sellerColor(client.createdBy, sellerColors);
  const puedeFacturar = canRegistrarFacturacion(role);
  // En "Moto Facturada" sin comisión: movida antes de esta corrección, fallo
  // parcial offline o comisión eliminada. El chip "Sin facturar" la recupera.
  const sinFacturar = client.stage === 'moto_facturada' && !client.comisionId;
  const deAlex = esDeAlex(client);
  const indicadores = indicadoresDe(client);
  // Días en la etapa de hoy: Marga ya guarda cuándo llegó la tarjeta a su columna.
  const dias = inProcesos ? Math.floor((Date.now() - llegadaAColumna(client)) / 86_400_000) : 0;
  const atributos = atributosDe(client);
  const comentarios = comentariosDeTarjeta(client, abierta);
  const esquema = client.creditScheme ? etiquetaEsquema(client.creditScheme) : '';
  // Alex también etiqueta «Crédito» o «Motonómina»: si ya lo dice la venta, no se repite.
  const caracteristicas = caracteristicasDe(client).filter(
    (c) => !(c.clave === 'compra' && c.etiqueta === client.saleType) && !(c.clave === 'perfil' && c.etiqueta === esquema),
  );
  // Dueño: una sola línea cuando «Registró» y «Vendedor Prospect Team» son la misma persona.
  const otroVendedor = client.prospectTeamSeller && client.prospectTeamSeller !== client.createdBy ? client.prospectTeamSeller : '';

  // Mover no debe saltarse la facturación: llevar la tarjeta a "Moto
  // Facturada" abre la captura, y cancelarla la regresa a su columna.
  async function moverA(stage) {
    const origen = client.stage;
    await moveClient(client.id, client.section, stage);
    if (stage !== 'moto_facturada' || !puedeFacturar) return;
    openFacturacion(client, () => {
      const columna = clients
        .filter((c) => c.section === client.section && c.stage === origen)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      return applyBoardReorder(regresoAColumna(columna, client.id, origen));
    });
  }

  const etiquetaDe = (col) =>
    AUTO_TRANSITIONS[`${client.section}:${col.id}`]?.section === 'procesos' ? 'Pasar a Procesos' : col.label;
  const siguiente = canMove ? etapaSiguiente(boardColumns, client.stage) : null;

  async function llevarA(col) {
    etapas.cerrar();
    const origen = { section: client.section, stage: client.stage };
    const nombre = (fullName(client) || 'Cliente').split(' ')[0];
    try {
      await moverA(col.id);
    } catch (err) {
      avisar(err?.message || 'No se pudo mover al cliente.');
      return;
    }
    // Facturar o entregar no se deshacen desde aquí: tienen su propio flujo.
    const reversible = col.id !== 'moto_facturada' && col.id !== 'moto_entregada';
    avisar(`${nombre} → ${etiquetaDe(col)}`, reversible ? () => moveClient(client.id, origen.section, origen.stage) : null);
  }

  const chipFactura = (tono, texto, ayuda) =>
    puedeFacturar ? (
      <button
        type="button"
        {...noDrag}
        onClick={(e) => {
          e.stopPropagation();
          openFacturacion(client);
        }}
        title={ayuda}
        className={`m-chip m-toque underline decoration-dotted underline-offset-2 transition ${tono}`}
      >
        {texto}
      </button>
    ) : (
      <span className={`m-chip ${tono}`}>{texto}</span>
    );

  return (
    <div
      style={{ borderLeftColor: accent, borderLeftWidth: '3px' }}
      className={`group relative rounded-xl border border-white/[0.08] bg-navy-800 p-3 transition md:bg-navy-700
        ${dragging ? 'ring-2 ring-sky2/60' : 'hover:border-white/20'}`}
    >
      <div className="flex items-start gap-1">
        <button
          type="button"
          onClick={() => setAbierta((v) => !v)}
          aria-expanded={abierta}
          title={abierta ? 'Ocultar detalles' : 'Ver detalles'}
          className="m-toque-alto -m-1 flex min-w-0 flex-1 items-start gap-2 rounded-lg p-1 text-left"
        >
          <Avatar photo={fotoDeTarjeta(client, sellerAvatars)} name={client.createdBy} color={accent} size={22} fallback="inicial" />
          <h4 className="min-w-0 flex-1 break-words text-sm font-semibold leading-[22px] text-ink">
            {fullName(client) || 'Sin nombre'}
          </h4>
          <ChevronDown size={18} className={`mt-0.5 shrink-0 text-ink-faint transition ${abierta ? 'rotate-180' : ''}`} />
        </button>
        <div className="-mr-1.5 flex shrink-0 tactil:ml-2.5" {...noDrag}>
          {hasMenu && (
            <button
              type="button"
              ref={menu.ref}
              onClick={menu.alternar}
              className="m-toque grid h-[22px] w-6 place-items-center rounded-md text-ink-faint transition hover:bg-white/5 hover:text-ink"
              aria-label="Acciones"
              aria-expanded={menu.abierto}
            >
              <MoreVertical size={17} />
            </button>
          )}
        </div>
        {menu.pintar(
          <>
            {editable && (
              <>
                <OpcionMenu icon={Pencil} onClick={() => { menu.cerrar(); openEditClient(client); }}>Editar</OpcionMenu>
                {/* Undo an accidental hand-off: land on the last real Prospectos stage. */}
                {inProcesos && (
                  <OpcionMenu
                    icon={Undo2}
                    onClick={async () => {
                      menu.cerrar();
                      if (
                        await confirmar(`${fullName(client)} vuelve de Procesos a Prospectos, en «Envío de docs / Cita agendada».`, {
                          titulo: 'Regresar a Prospectos', accion: 'Regresar',
                        })
                      )
                        moveClient(client.id, 'prospectos', 'envio_docs_cita');
                    }}
                  >
                    Regresar a Prospectos
                  </OpcionMenu>
                )}
                <OpcionMenu icon={Ban} tono="text-state-warning" onClick={() => { menu.cerrar(); openCancelClient(client); }}>
                  Cancelar cliente
                </OpcionMenu>
              </>
            )}
            {deletable && (
              <OpcionMenu
                icon={Trash2}
                tono="text-state-danger"
                onClick={async () => {
                  menu.cerrar();
                  if (await confirmar(mensajeEliminarCliente(client, comisionesDeCliente(client)), { titulo: 'Eliminar cliente', accion: 'Eliminar', peligro: true }))
                    deleteClient(client.id).catch((err) => mostrarError(err.message));
                }}
              >
                Eliminar
              </OpcionMenu>
            )}
          </>,
        )}
      </div>

      {(client.phone || client.motorcycles) && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-muted">
          {client.phone && (
            <span className="inline-flex items-center gap-1 tabular-nums text-ink">
              {client.phone}
              <CopyButton value={client.phone} label="Copiar teléfono" {...noDrag} />
            </span>
          )}
          {client.motorcycles && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <Bike size={14} className="shrink-0 text-sky2" />
              <span className="truncate">{client.motorcycles}</span>
            </span>
          )}
        </div>
      )}

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {indicadores.length > 0 && (
          <span className="mr-0.5 inline-flex h-[22px] items-center gap-1">
            {indicadores.map((i) => {
              const { Icon, clase } = INDICADOR[i.tono];
              return (
                <span key={i.clave} title={i.etiqueta} role="img" aria-label={i.etiqueta}>
                  <Icon size={16} className={clase} />
                </span>
              );
            })}
          </span>
        )}
        <RelojEspera client={client} />
        {inProcesos && dias > 0 && (
          <span className={`m-chip whitespace-nowrap ${dias >= DIAS_LIMITE.procesos ? 'bg-state-warning/15 text-state-warning' : 'bg-white/[0.06] text-ink-muted'}`} title="Tiempo en esta etapa">
            <Hourglass size={12} /> {dias} {dias === 1 ? 'día' : 'días'} aquí
          </span>
        )}
        {inProcesos && client.folioDinamo && <span className="self-center whitespace-nowrap text-2xs text-ink-faint">Folio {client.folioDinamo}</span>}
        {client.saleType && (
          <span className="m-chip whitespace-nowrap bg-sky2/15 text-sky2-light">{[client.saleType, esquema].filter(Boolean).join(' · ')}</span>
        )}
        {!client.saleType && esquema && <span className="m-chip bg-white/[0.06] text-ink-muted">{esquema}</span>}
        {sinFacturar && chipFactura('bg-state-warning/15 text-state-warning hover:bg-state-warning/25', 'Sin facturar', 'Capturar la facturación de esta venta')}
        {client.comisionId && chipFactura('bg-state-success/15 text-state-success hover:bg-state-success/25', 'Facturada', 'Editar la facturación de esta venta')}
      </div>

      {/* Folio y avance en Dinamo (se mueve solo; ver bandeja-dinamo/api/_procesos.js). */}
      {client.folioDinamo && (
        <EtapasDinamo folio={client.folioDinamo} credito={dinamoPorFolio[String(client.folioDinamo)]} noDrag={noDrag} />
      )}

      {/* Comentarios: en Procesos siempre visibles, esté o no abierta la tarjeta. */}
      {comentarios.mostrar && (
        <div data-comentarios className="mt-2 flex items-start gap-1.5 rounded-lg bg-navy-900/50 px-2 py-1.5">
          <StickyNote size={13} className="mt-0.5 shrink-0 text-gold" />
          {comentarios.vacio ? (
            <p className="text-2xs text-ink-faint">Sin comentarios</p>
          ) : (
            <p className={`whitespace-pre-line text-2xs text-ink-muted ${comentarios.completo ? '' : 'line-clamp-3'}`}>{comentarios.texto}</p>
          )}
        </div>
      )}

      {abierta && (
        <div className="mt-2 space-y-2 border-t border-white/[0.08] pt-2">
          <div className="space-y-1 text-xs text-ink-muted">
            {client.createdBy && (
              <p className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
                <span className="truncate">
                  {deAlex && client.section === 'prospectos' ? vendedorAsignado(client) : `Registró: ${client.createdBy}`}
                </span>
              </p>
            )}
            {otroVendedor && (
              <p className="flex items-center gap-1.5"><UserCheck size={13} className="text-sky2" /> <span className="truncate">Vendedor Prospect Team: {otroVendedor}</span></p>
            )}
            {inProcesos && (
              <p className="flex items-center gap-2">
                <UserCog size={13} style={client.promotorEncargado ? { color: sellerColor(client.promotorEncargado, sellerColors) } : undefined} />
                <span className="truncate">{client.promotorEncargado ? `Promotor: ${client.promotorEncargado}` : 'Sin promotor'}</span>
              </p>
            )}
          </div>

          {deAlex && client.resumenAlex && (
            <div className="flex items-start gap-1.5 rounded-lg bg-navy-900/50 px-2 py-1.5">
              <Bot size={13} className="mt-0.5 shrink-0 text-sky2" />
              <p className="whitespace-pre-line text-2xs text-ink-muted">
                <span className="font-semibold text-sky2-light">Alex: </span>
                {client.resumenAlex}
              </p>
            </div>
          )}

          {atributos.length > 0 && (
            <dl className="space-y-0.5 rounded-lg bg-navy-900/50 px-2 py-1.5 text-2xs" title="Datos del cliente que Alex juntó en la conversación">
              {atributos.map((a) => (
                <div key={a.clave} className="flex gap-1.5">
                  <dt className="shrink-0 text-ink-faint">{a.etiqueta}:</dt>
                  <dd className="min-w-0 break-words text-ink-muted">{a.valor}</dd>
                </div>
              ))}
            </dl>
          )}

          {caracteristicas.length > 0 && (
            <div className="flex flex-wrap gap-1" title="Etiquetas de Alex (solo lectura)">
              {caracteristicas.map((c) => (
                <span key={c.clave} className={`m-chip ${TONO_CHIP[c.tono]}`}>{c.etiqueta}</span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-x-4 gap-y-1.5" {...noDrag}>
            <Checkbox
              checked={!!client.buroAutorizado}
              onChange={(v) => editable && updateClient(client.id, { buroAutorizado: v })}
              disabled={!editable}
              label="Buró autorizado"
              className={`text-xs ${editable ? '' : 'cursor-default opacity-60'}`}
            />
            {inProcesos && (
              <Checkbox
                checked={!!client.engancheDejado}
                onChange={(v) => editable && updateClient(client.id, { engancheDejado: v })}
                disabled={!editable}
                label="Enganche dejado"
                className={`text-xs ${editable ? '' : 'cursor-default opacity-60'}`}
              />
            )}
          </div>

          <p className="flex items-center gap-1 text-2xs text-ink-faint">
            <Clock size={12} /> {formatDateTime(client.updatedAt)}
          </p>
        </div>
      )}

      <div className="mt-2 flex flex-wrap gap-1.5">
        <Contacto client={client} noDrag={noDrag} />

      {canMove && (
        <div className="flex min-w-0 grow basis-[150px]" {...noDrag}>
          {siguiente && (
            <button
              type="button"
              onClick={() => llevarA(siguiente)}
              title={`Mover a ${etiquetaDe(siguiente)}`}
              className="flex min-h-[32px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-l-[10px] border border-white/10 bg-navy-700 px-2 py-1 text-2xs font-semibold text-ink transition hover:border-white/25 tactil:min-h-[44px] md:bg-navy-800"
            >
              <span className="text-center leading-[15px]">{etiquetaDe(siguiente)}</span>
              <ArrowRight size={15} className="shrink-0 text-gold" />
            </button>
          )}
          <button
            type="button"
            ref={etapas.ref}
            onClick={etapas.alternar}
            aria-label="Elegir otra etapa"
            aria-expanded={etapas.abierto}
            title="Elegir otra etapa"
            className={`flex min-h-[32px] items-center justify-center gap-1.5 border border-white/10 bg-navy-700 text-xs font-semibold text-ink-muted transition hover:border-white/25 hover:text-ink tactil:min-h-[44px] md:bg-navy-800 ${
              siguiente ? '-ml-px w-8 rounded-r-[10px] tactil:w-11' : 'flex-1 rounded-[10px]'
            }`}
          >
            {!siguiente && 'Mover a…'}
            <ChevronDown size={16} />
          </button>
          {etapas.pintar(
            <>
              <p className="px-3 pb-1 pt-1.5 text-2xs text-ink-faint">Mover a {(fullName(client) || 'este cliente').split(' ')[0]} a…</p>
              {boardColumns.map((col) => {
                const aqui = col.id === client.stage;
                const pasa = !!AUTO_TRANSITIONS[`${client.section}:${col.id}`];
                return (
                  <OpcionMenu key={col.id} disabled={aqui} onClick={() => llevarA(col)} tono={aqui ? 'text-ink-faint' : pasa ? 'font-semibold text-gold' : 'text-ink'}>
                    <span className={`h-2 w-2 shrink-0 rounded-full ${aqui ? 'bg-gold' : 'bg-white/25'}`} />
                    <span className="min-w-0 flex-1">{etiquetaDe(col)}{aqui && ' (aquí está)'}</span>
                    {pasa && <ArrowRight size={15} />}
                  </OpcionMenu>
                );
              })}
            </>,
          )}
        </div>
      )}
      </div>
    </div>
  );
}

export default function ClientCard({ client }) {
  const { user, role } = useAuth();
  const draggable = canEditClient(role, client, user?.username);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: client.id,
    disabled: !draggable,
  });

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={draggable ? 'm-draggable cursor-grab active:cursor-grabbing' : ''}
      {...(draggable ? attributes : {})}
      {...listeners}
    >
      <CardBody client={client} />
    </div>
  );
}
