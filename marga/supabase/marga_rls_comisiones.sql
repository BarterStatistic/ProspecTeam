-- Marga: permisos por rol en comisiones y configuración. Proyecto ehyqexzaauvjoioafqdz.
--
-- Hasta hoy `marga_miembros` (marga_auth_cierre.sql) dejaba a cualquier usuario con sesión leer y escribir
-- TODAS las comisiones y las tasas desde la consola del navegador; ocultarlas era solo cosa de la pantalla.
-- Esta migración pone en la base la misma regla que src/lib/permissions.js:
--
--   marga_comisiones
--     admin     -> todo.
--     promotor  -> lee, crea y corrige (factura ventas: canRegistrarFacturacion). No borra ni marca pagos.
--     vendedor  -> no toca la tabla. Lee SOLO las suyas con marga_leer_comisiones(), sin la ganancia del
--                  administrador, la comisión total, la tasa ni lo del promotor.
--   marga_config (tasas, cortes, meses de venta, disponibilidad de motos)
--     todos los miembros leen (la app calcula con eso la fecha de pago); solo el admin escribe.
--
-- El promotor sí recibe el desglose completo: la app calcula los importes en su dispositivo al facturar.
--
-- Orden para aplicar:
--   1. Publicar la versión de Marga que lee con marga_leer_comisiones() (sin este SQL sigue igual que hoy).
--      Con el SQL y la versión vieja, el vendedor vería su panel de Comisiones vacío.
--   2. Aplicar ESTE archivo en el editor SQL de Supabase.
--   3. Correr supabase/verificacion/marga_rls_comisiones.sql y entrar como un vendedor.
-- Volver atrás: supabase/marga_rls_comisiones_rollback.sql.
--
-- Es independiente de marga_rls_vendedor.sql (clientes, PR #38). No toca a Alex, n8n ni las Edge Functions:
-- usan service_role, que no pasa por RLS.

begin;

-- ---------------------------------------------------------------------------
-- Lectura de comisiones según el rol: { completo, filas: [{ id, data }] }.
-- `completo` = false avisa a la app que recibió solo las suyas y recortadas.
-- Los campos se listan uno por uno: uno nuevo queda oculto hasta agregarlo aquí.
-- ---------------------------------------------------------------------------
create or replace function public.marga_leer_comisiones()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rol text;
  v_yo text;
  v_filas jsonb;
begin
  select u.data->>'role', u.data->>'username' into v_rol, v_yo
    from public.marga_users u where u.auth_id = auth.uid();
  if v_rol is null then
    raise exception 'Solo usuarios de Marga.' using errcode = '42501';
  end if;

  if v_rol in ('admin', 'promotor') then
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'data', c.data) order by c.id), '[]'::jsonb)
      into v_filas from public.marga_comisiones c;
    return jsonb_build_object('completo', true, 'filas', v_filas);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'data', (
           select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
             from jsonb_each(c.data) e
            where e.key in (
              'id', 'clienteId', 'clienteNombre', 'vendedor', 'moto', 'incluyeServicio', 'tipoVenta',
              'esquemaId', 'numeroVenta', 'nivelRacha', 'porcentajeRacha', 'comisionVendedor',
              'fechaFacturacion', 'mesVenta', 'pagado', 'pagadoAt', 'createdAt')
         )) order by c.id), '[]'::jsonb)
    into v_filas
    from public.marga_comisiones c
   where coalesce(v_yo, '') <> '' and c.data->>'vendedor' = v_yo;
  return jsonb_build_object('completo', false, 'filas', v_filas);
end $$;

revoke all on function public.marga_leer_comisiones() from public, anon;
grant execute on function public.marga_leer_comisiones() to authenticated;

-- ---------------------------------------------------------------------------
-- marga_comisiones
-- ---------------------------------------------------------------------------
drop policy if exists marga_app on public.marga_comisiones;
drop policy if exists marga_miembros on public.marga_comisiones;
drop policy if exists marga_comisiones_leer on public.marga_comisiones;
drop policy if exists marga_comisiones_crear on public.marga_comisiones;
drop policy if exists marga_comisiones_editar on public.marga_comisiones;
drop policy if exists marga_comisiones_borrar on public.marga_comisiones;

create policy marga_comisiones_leer on public.marga_comisiones for select to authenticated
  using ((select public.marga_rol()) in ('admin', 'promotor'));
create policy marga_comisiones_crear on public.marga_comisiones for insert to authenticated
  with check ((select public.marga_rol()) in ('admin', 'promotor'));
create policy marga_comisiones_editar on public.marga_comisiones for update to authenticated
  using ((select public.marga_rol()) in ('admin', 'promotor'))
  with check ((select public.marga_rol()) in ('admin', 'promotor'));
create policy marga_comisiones_borrar on public.marga_comisiones for delete to authenticated
  using ((select public.marga_rol()) = 'admin');

-- El pago lo marca solo el admin. Sin security definer a propósito: `current_user` es quien llama
-- (authenticated desde la app; service_role o postgres desde el servidor), igual que marga_users_guard.
create or replace function public.marga_comisiones_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and coalesce(public.marga_rol(), '') <> 'admin' then
    if tg_op = 'INSERT' then
      -- Un upsert sobre una comisión que ya existe también pasa por aquí: en ese caso decide el UPDATE.
      if coalesce(new.data->>'pagado', 'false') <> 'false'
         and not exists (select 1 from public.marga_comisiones c where c.id = new.id) then
        raise exception 'Solo un administrador marca pagos.' using errcode = '42501';
      end if;
    elsif coalesce(new.data->>'pagado', 'false') <> coalesce(old.data->>'pagado', 'false')
       or new.data->>'pagadoAt' is distinct from old.data->>'pagadoAt' then
      raise exception 'Solo un administrador marca pagos.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

revoke all on function public.marga_comisiones_guard() from public, anon, authenticated;
drop trigger if exists marga_comisiones_guard on public.marga_comisiones;
create trigger marga_comisiones_guard
  before insert or update on public.marga_comisiones
  for each row execute function public.marga_comisiones_guard();

-- ---------------------------------------------------------------------------
-- marga_config
-- ---------------------------------------------------------------------------
drop policy if exists marga_app on public.marga_config;
drop policy if exists marga_miembros on public.marga_config;
drop policy if exists marga_config_leer on public.marga_config;
drop policy if exists marga_config_crear on public.marga_config;
drop policy if exists marga_config_editar on public.marga_config;
drop policy if exists marga_config_borrar on public.marga_config;

create policy marga_config_leer on public.marga_config for select to authenticated
  using ((select public.marga_es_miembro()));
create policy marga_config_crear on public.marga_config for insert to authenticated
  with check ((select public.marga_rol()) = 'admin');
create policy marga_config_editar on public.marga_config for update to authenticated
  using ((select public.marga_rol()) = 'admin')
  with check ((select public.marga_rol()) = 'admin');
create policy marga_config_borrar on public.marga_config for delete to authenticated
  using ((select public.marga_rol()) = 'admin');

commit;
