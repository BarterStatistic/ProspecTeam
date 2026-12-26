-- 2026-12-25. En el banco de pruebas Alex leía "Precio lista" (sin servicio) de "Motos" y lo
-- anunciaba como "con servicio incluido". Ningún precio que Alex pueda leer va ya sin servicio,
-- y cada cifra de la tabla lleva su etiqueta.
drop view public."Motos";
create view public."Motos" as
select mo.id, mo.tipo as "Tipo de moto", mo.nombre as "Modelo",
  (round(mo.precio_lista * (1 - coalesce((select max(d.pct) from public.promo_descuentos d
      join public.promo_eventos e on e.id = d.evento_id
     where e.activa and upper(d.modelo) = upper(mo.nombre)), 0) / 100)) + mo.servicio_preventivo)::bigint
                                            as "Precio de contado con servicio incluido",
  (round(mo.precio_lista * (1 - public.promo_desc_modelo(mo.nombre) / 100)) + mo.servicio_preventivo)::bigint
                                            as "Precio a credito con servicio incluido",
  mo.descripcion as "Descripción moto",
  (select c.parcialidad from public.cotizar(mo.nombre, 'motonomina', (select enganche_min from public.esquemas where id='motonomina'), true) c where c.plazo = 72)::bigint as "Pago quincenal en Motonomina",
  mo.imagen_url as "Image_URL",
  (select c.parcialidad from public.cotizar(mo.nombre, 'enganche50', 50::numeric, true) c where c.plazo = 72)::bigint as "Pago quincenal 50% de enganche",
  (select c.parcialidad from public.cotizar(mo.nombre, 'credinamo', (select enganche_min from public.esquemas where id='credinamo'), true) c where c.plazo = 72)::bigint as "Pago quincenal en credinamo, pensionados o dueño de negocio",
  case when mo.precio_lista <= (select r.precio_lista from public.modelos r where r.nombre = 'R4') then
  (select c.parcialidad from public.cotizar(mo.nombre, 'motoxpress', (select enganche_min from public.esquemas where id='motoxpress'), true) c where c.plazo = 72)::bigint end as "Pago quincenal en motoxpress",
  (select c.parcialidad from public.cotizar(mo.nombre, 'motonomina', 30::numeric, true) c where c.plazo = 72)::bigint as "Pago quincenal para personal de seguridad"
from public.modelos mo where mo.activo order by mo.orden;
grant select on public."Motos" to anon, authenticated, service_role;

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
select 'TABLA DE PRECIOS VIGENTE (dato oficial del catalogo, no es una sugerencia). Antes de escribir cualquier precio, busca aqui la linea de esa moto y COPIA sus cifras. Reglas obligatorias:
- Todo precio, enganche o pago que des sale de esta tabla o de la Calculadora. Todo ya trae el servicio incluido; dilo asi: "con servicio incluido".
- Si preguntan de contado, da CONTADO. Si es a credito o no lo sabes, da el enganche y el pago de su caso (si no sabes como cobra, usa "nomina en tarjeta" diciendo "desde").
- Las cifras de los ejemplos de tus instrucciones son inventadas: nunca se las des a un cliente. Si antes diste una cifra distinta a la de esta tabla, corrigela.
- Los descuentos ya estan aplicados: no los vuelvas a restar. Los pagos son quincenales, aproximados, con el enganche minimo y plazo maximo de 72 quincenas. Con otro enganche o pagos semanales usa la Calculadora.
- Si un modelo no esta en la tabla, no des precio: un asesor lo confirma.
' || string_agg(
    '* ' || nombre
    || ': CONTADO $' || to_char(round(precio_lista * (1 - pct_contado / 100)) + servicio_preventivo, 'FM999,999')
    || case when pct_contado > 0 then ' (ya con ' || pct_contado::float8 || '% de descuento)' else '' end
    || '; CREDITO $' || to_char(precio, 'FM999,999')
    || '; nomina en tarjeta: enganche $' || to_char(ceil(en), 'FM999,999') || ', pago $' || to_char(pn, 'FM999,999')
    || '; recibos SAT, pensionado o negocio: enganche $' || to_char(ceil(ec), 'FM999,999') || ', pago $' || to_char(pc, 'FM999,999')
    || '; sin comprobar ingresos: ' || case when cabe_mx then 'enganche $' || to_char(ceil(ex), 'FM999,999') || ', pago $' || to_char(px, 'FM999,999') else 'no aplica' end,
    E'\n' order by orden)
from f
$f$;
