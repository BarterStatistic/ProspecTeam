-- 2026-12-25. Alex daba precios que no son del catálogo y cotizaba sin servicio.
-- 1) alex_precios_texto(): tabla de precios vigente, siempre con servicio incluido.
-- 2) alex_contexto() la entrega en cada mensaje, junto con las directivas.
-- 3) cotizar_monto() (Calculadora de Alex) y la vista "Motos" cotizan con servicio.
create or replace function public.alex_precios_texto()
returns text language sql stable set search_path to '' as $f$
with m as (
  select mo.orden, mo.nombre, mo.precio_lista, mo.servicio_preventivo,
         coalesce((select max(d.pct) from public.promo_descuentos d
                     join public.promo_eventos e on e.id = d.evento_id
                    where e.activa and upper(d.modelo) = upper(mo.nombre)), 0) as pct_contado,
         mo.precio_lista <= (select r.precio_lista from public.modelos r where r.nombre = 'R4') as cabe_mx
    from public.modelos mo where mo.activo
), f as (
  select m.*, n.precio, n.enganche_monto en, n.parcialidad pn, c.enganche_monto ec, c.parcialidad pc,
         x.enganche_monto ex, x.parcialidad px
    from m
    left join lateral (select q.* from public.cotizar(m.nombre, 'motonomina',
         (select enganche_min from public.esquemas where id = 'motonomina'), true) q where q.plazo = 72) n on true
    left join lateral (select q.* from public.cotizar(m.nombre, 'credinamo',
         (select enganche_min from public.esquemas where id = 'credinamo'), true) q where q.plazo = 72) c on true
    left join lateral (select q.* from public.cotizar(m.nombre, 'motoxpress',
         (select enganche_min from public.esquemas where id = 'motoxpress'), true) q where q.plazo = 72 and m.cabe_mx) x on true
)
select 'TABLA DE PRECIOS VIGENTE (dato oficial del catalogo, no es una sugerencia). Reglas obligatorias:
- Todo precio, enganche o pago que des sale de esta tabla o de la Calculadora. SIEMPRE con el servicio incluido; dilo asi: "con servicio incluido". Nunca des el precio de lista sin servicio.
- Las cifras de los ejemplos de tus instrucciones (como "$2,500 de enganche y $890 por quincena") son inventadas: nunca se las des a un cliente.
- Si antes en la conversacion diste una cifra distinta, corrigela con la de esta tabla.
- Los descuentos ya estan aplicados: no los vuelvas a restar. Pago = quincenal aproximado con el enganche minimo y plazo maximo de 72 quincenas. Con otro enganche o pagos semanales usa la Calculadora, que tambien incluye el servicio.
- Si un modelo no esta en la tabla, no des precio: un asesor lo confirma.
Modelo | Contado | Precio a credito | Motonomina: enganche y pago | Credinamo: enganche y pago | MotoXpress: enganche y pago
' || string_agg(
    nombre
    || ' | $' || to_char(round(precio_lista * (1 - pct_contado / 100)) + servicio_preventivo, 'FM999,999')
    || case when pct_contado > 0 then ' (ya con ' || pct_contado::float8 || '% de descuento)' else '' end
    || ' | $' || to_char(precio, 'FM999,999')
    || ' | $' || to_char(ceil(en), 'FM999,999') || ' y $' || to_char(pn, 'FM999,999')
    || ' | $' || to_char(ceil(ec), 'FM999,999') || ' y $' || to_char(pc, 'FM999,999')
    || ' | ' || case when cabe_mx then '$' || to_char(ceil(ex), 'FM999,999') || ' y $' || to_char(px, 'FM999,999') else 'no aplica' end,
    E'\n' order by orden)
from f
$f$;
revoke all on function public.alex_precios_texto() from public, anon, authenticated;
grant execute on function public.alex_precios_texto() to service_role;

create or replace function public.alex_contexto(p_conversation_id text)
returns jsonb language sql stable set search_path to '' as $f$
  select jsonb_build_object(
    'anuncio', (
      select left(regexp_replace(coalesce(o.anuncio_texto, ''), '\s+', ' ', 'g'), 280)
        from public.leads_origen o
       where o.conversation_id::text = btrim(p_conversation_id)
       order by o.llegada desc limit 1),
    'tarjeta', (
      select jsonb_build_object(
               'seccion', c.data->>'section',
               'columna', c.data->>'stage',
               'vendedor', c.data->>'createdBy',
               'en_proceso', c.data->>'section' <> 'prospectos',
               'buro_autorizado', coalesce((c.data->>'buroAutorizado')::boolean, false))
        from public.marga_clients c
       where c.id = 'alex-' || btrim(p_conversation_id)
          or c.data->>'conversationId' = btrim(p_conversation_id)
       order by (c.id = 'alex-' || btrim(p_conversation_id)) desc
       limit 1),
    'directivas', concat_ws(E'\n\n', public.alex_directivas_texto(), public.alex_precios_texto())
  )
$f$;

-- Mismo cuerpo de cotizar_monto; solo cambia el valor por omisión del servicio.
do $d$
declare d text := pg_get_functiondef('public.cotizar_monto(text,text,numeric,boolean)'::regprocedure);
begin
  execute replace(d, 'p_con_servicio boolean DEFAULT false', 'p_con_servicio boolean DEFAULT true');
end $d$;

-- Pagos con servicio y con el enganche mínimo vigente de cada esquema.
create or replace view public."Motos" as
select id, tipo as "Tipo de moto", nombre as "Modelo",
  precio_lista::bigint as "Precio lista (promoción)",
  descripcion as "Descripción moto",
  (select c.parcialidad from public.cotizar(mo.nombre, 'motonomina', (select enganche_min from public.esquemas where id='motonomina'), true) c where c.plazo = 72)::bigint as "Pago quincenal en Motonomina",
  imagen_url as "Image_URL",
  (select c.parcialidad from public.cotizar(mo.nombre, 'enganche50', 50::numeric, true) c where c.plazo = 72)::bigint as "Pago quincenal 50% de enganche",
  (select c.parcialidad from public.cotizar(mo.nombre, 'credinamo', (select enganche_min from public.esquemas where id='credinamo'), true) c where c.plazo = 72)::bigint as "Pago quincenal en credinamo, pensionados o dueño de negocio",
  (select c.parcialidad from public.cotizar(mo.nombre, 'motoxpress', (select enganche_min from public.esquemas where id='motoxpress'), true) c where c.plazo = 72)::bigint as "Pago quincenal en motoxpress",
  (select c.parcialidad from public.cotizar(mo.nombre, 'motonomina', 30::numeric, true) c where c.plazo = 72)::bigint as "Pago quincenal para personal de seguridad",
  (precio_lista + servicio_preventivo)::bigint as "Precio paquete"
from public.modelos mo where activo order by orden;
