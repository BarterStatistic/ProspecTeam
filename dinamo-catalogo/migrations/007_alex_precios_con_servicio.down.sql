-- Reversa de 007: Alex deja de recibir la tabla y vuelve a cotizar sin servicio.
do $d$
declare d text;
begin
  d := pg_get_functiondef('public.alex_contexto(text)'::regprocedure);
  execute replace(d, 'concat_ws(E''\n\n'', public.alex_directivas_texto(), public.alex_precios_texto())', 'public.alex_directivas_texto()');
  d := pg_get_functiondef('public.cotizar_monto(text,text,numeric,boolean)'::regprocedure);
  execute replace(d, 'p_con_servicio boolean DEFAULT true', 'p_con_servicio boolean DEFAULT false');
end $d$;
drop function public.alex_precios_texto();
create or replace view public."Motos" as
select id, tipo as "Tipo de moto", nombre as "Modelo",
  precio_lista::bigint as "Precio lista (promoción)",
  descripcion as "Descripción moto",
  (select c.parcialidad from public.cotizar(mo.nombre, 'motonomina', 5::numeric, false) c where c.plazo = 72)::bigint as "Pago quincenal en Motonomina",
  imagen_url as "Image_URL",
  (select c.parcialidad from public.cotizar(mo.nombre, 'enganche50', 50::numeric, false) c where c.plazo = 72)::bigint as "Pago quincenal 50% de enganche",
  (select c.parcialidad from public.cotizar(mo.nombre, 'credinamo', 10::numeric, false) c where c.plazo = 72)::bigint as "Pago quincenal en credinamo, pensionados o dueño de negocio",
  (select c.parcialidad from public.cotizar(mo.nombre, 'motoxpress', 25::numeric, false) c where c.plazo = 72)::bigint as "Pago quincenal en motoxpress",
  (select c.parcialidad from public.cotizar(mo.nombre, 'motonomina', 30::numeric, false) c where c.plazo = 72)::bigint as "Pago quincenal para personal de seguridad",
  (precio_lista + servicio_preventivo)::bigint as "Precio paquete"
from public.modelos mo where activo order by orden;
