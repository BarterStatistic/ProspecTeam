-- Marga: cada vendedor lee en la base solo SUS clientes (2026-12-10). Proyecto ehyqexzaauvjoioafqdz.
--
-- Hasta hoy la regla «Alejandro no ve los de Emmanuel ni al revés» (2026-11-17) era solo un filtro de la
-- app (canSeeClient, src/lib/permissions.js): la RLS `marga_miembros` dejaba a cualquier usuario de Marga
-- leer TODOS los clientes desde la consola del navegador o con su sesión. Esta migración pone la misma
-- regla en la base:
--
--   admin y promotor  -> todo, como hasta hoy (el promotor mueve tarjetas de Procesos a Ventas,
--                        Cancelados o Prospectos; si la base se las escondiera al moverlas, fallaría).
--   vendedor (y cualquier otro rol, como en la app)
--                     -> Ventas: todas (las ve todo el equipo).
--                        Prospectos, Procesos y Cancelados: solo las suyas (createdBy = su usuario, o
--                        "Vendedor Prospect Team" = su usuario, sin importar mayúsculas ni acentos).
--
-- Como el vendedor ya no ve las tarjetas de otros, dos cosas de la app que las necesitaban pasan por
-- funciones seguras (security definer) que solo hacen eso:
--   marga_buscar_duplicado(telefono, nombre)  aviso de «Posible cliente duplicado» y de tarjeta de Alex con
--       el mismo teléfono. Regresa la tarjeta que coincide (la que ya veía el vendedor en ese aviso). Solo
--       busca por teléfono exacto o nombre completo exacto: no sirve para listar clientes.
--   marga_sustituir_cliente(id, telefono, nombre, cambio)  botón «Sustituir» sobre una tarjeta ajena:
--       solo si la tarjeta coincide con lo capturado, solo los campos de la sustitución, solo para quedarse
--       uno mismo con ella y, si acaso, pasarla a Procesos.
--
-- Orden para aplicar (lo hace Braulio, el modo automático no aplica SQL en producción):
--   1. Publicar la versión de Marga que llama a estas funciones (sin el SQL, la app sigue igual que hoy).
--   2. Aplicar ESTE archivo en el editor SQL de Supabase.
--   3. Comprobar con supabase/verificacion/marga_rls_vendedor.sql y entrando como un vendedor.
-- Volver atrás: supabase/marga_rls_vendedor_rollback.sql (deja la política `marga_miembros` de antes).
--
-- No toca a Alex, n8n, Bartersito ni las Edge Functions: usan service_role, que no pasa por RLS.

-- ---------------------------------------------------------------------------
-- Normalización (igual que normalizeName y normalizePhone de src/lib/clients.js)
-- ---------------------------------------------------------------------------
create or replace function public.marga_normaliza_nombre(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
           btrim(lower(translate(coalesce(p, ''),
             'ÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇáàäâãéèëêíìïîóòöôõúùüûñç',
             'AAAAAEEEEIIIIOOOOOUUUUNCaaaaaeeeeiiiiooooouuuunc'))),
           '\s+', ' ', 'g')
$$;

create or replace function public.marga_normaliza_tel(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(coalesce(p, ''), '\D', '', 'g')
$$;

-- ---------------------------------------------------------------------------
-- ¿Quien hace la petición puede ver este cliente? Espejo de canSeeClient.
-- Se lee de marga_users en cada llamada (como marga_rol): un cambio de rol aplica al instante.
-- ---------------------------------------------------------------------------
create or replace function public.marga_puede_leer_cliente(d jsonb)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when u.data->>'role' in ('admin', 'promotor') then true
    when d->>'section' = 'ventas' then true
    when coalesce(d->>'section', '') not in ('prospectos', 'procesos', 'cancelados') then false
    when coalesce(u.data->>'username', '') = '' then false
    when coalesce(d->>'createdBy', '') <> '' and d->>'createdBy' = u.data->>'username' then true
    else public.marga_normaliza_nombre(d->>'prospectTeamSeller') <> ''
         and public.marga_normaliza_nombre(d->>'prospectTeamSeller') = public.marga_normaliza_nombre(u.data->>'username')
  end
  from public.marga_users u
  where u.auth_id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Políticas de marga_clients (las demás tablas de Marga no cambian)
-- ---------------------------------------------------------------------------
drop policy if exists marga_miembros on public.marga_clients;
drop policy if exists marga_clients_leer on public.marga_clients;
drop policy if exists marga_clients_crear on public.marga_clients;
drop policy if exists marga_clients_editar on public.marga_clients;
drop policy if exists marga_clients_borrar on public.marga_clients;

create policy marga_clients_leer on public.marga_clients for select to authenticated
  using (public.marga_puede_leer_cliente(data));
create policy marga_clients_crear on public.marga_clients for insert to authenticated
  with check (public.marga_es_miembro());
-- Solo se edita lo que se ve. El resultado puede salir de la vista del vendedor (no pasa con sus propias
-- tarjetas, que siguen siendo suyas en cualquier columna).
create policy marga_clients_editar on public.marga_clients for update to authenticated
  using (public.marga_puede_leer_cliente(data))
  with check (public.marga_es_miembro());
create policy marga_clients_borrar on public.marga_clients for delete to authenticated
  using (public.marga_puede_leer_cliente(data));

-- ---------------------------------------------------------------------------
-- Aviso de duplicado
-- ---------------------------------------------------------------------------
create or replace function public.marga_buscar_duplicado(p_telefono text, p_nombre text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tel text := public.marga_normaliza_tel(p_telefono);
  v_nom text := public.marga_normaliza_nombre(p_nombre);
  v_alex jsonb;
  v_dup jsonb;
begin
  if not coalesce(public.marga_es_miembro(), false) then
    raise exception 'Solo usuarios de Marga.' using errcode = '42501';
  end if;
  if v_tel = '' and v_nom = '' then
    return jsonb_build_object('alex', null, 'duplicado', null);
  end if;

  -- Tarjeta de Alex en Prospectos con el mismo teléfono (tarjetaDeAlexPorTelefono): no se captura otra.
  if v_tel <> '' then
    select c.data || jsonb_build_object('id', c.id) into v_alex
      from public.marga_clients c
     where c.data->>'origen' = 'alex'
       and c.data->>'section' = 'prospectos'
       and public.marga_normaliza_tel(c.data->>'phone') = v_tel
     order by c.updated_at desc
     limit 1;
  end if;

  -- findDuplicate: mismo teléfono o mismo nombre completo; gana la que coincide en ambos.
  select jsonb_build_object(
           'client', x.data || jsonb_build_object('id', x.id),
           'reason', case when x.t and x.n then 'nombre y teléfono' when x.t then 'teléfono' else 'nombre' end)
    into v_dup
    from (select c.id, c.data, c.updated_at,
                 (v_tel <> '' and public.marga_normaliza_tel(c.data->>'phone') = v_tel) as t,
                 (v_nom <> '' and public.marga_normaliza_nombre(
                    concat_ws(' ', c.data->>'firstName', c.data->>'lastName')) = v_nom) as n
            from public.marga_clients c) x
   where x.t or x.n
   order by (x.t and x.n) desc, x.t desc, x.updated_at desc
   limit 1;

  return jsonb_build_object('alex', v_alex, 'duplicado', v_dup);
end $$;

-- ---------------------------------------------------------------------------
-- «Sustituir» una tarjeta que el vendedor no ve (sustituirCliente de src/lib/db.js)
-- Regresa la tarjeta como estaba antes del cambio.
-- ---------------------------------------------------------------------------
create or replace function public.marga_sustituir_cliente(p_id text, p_telefono text, p_nombre text, p_cambio jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_yo text := public.marga_usuario_nombre();
  v_d jsonb;
  v_tel text := public.marga_normaliza_tel(p_telefono);
  v_nom text := public.marga_normaliza_nombre(p_nombre);
  k text;
  v_permitidos text[] := array[
    -- datosDeSustitucion
    'firstName', 'lastName', 'phone', 'saleType', 'creditScheme', 'motorcycles', 'prospectTeamSeller',
    'folioDinamo', 'notes', 'buroAutorizado', 'updatedAt',
    -- parcheReasignacion
    'createdBy',
    -- moveClient a Procesos
    'section', 'stage', 'order', 'llegoAColumna', 'fechaCancelacion'];
begin
  if coalesce(v_yo, '') = '' then
    raise exception 'Solo usuarios de Marga.' using errcode = '42501';
  end if;
  if p_cambio is null or jsonb_typeof(p_cambio) <> 'object' then
    raise exception 'Cambio no válido.' using errcode = '22023';
  end if;

  select data into v_d from public.marga_clients where id = p_id for update;
  if v_d is null then
    raise exception 'El cliente ya no existe.' using errcode = 'P0002';
  end if;

  -- Prueba de que quien llama capturó a este mismo cliente.
  if not ((v_tel <> '' and public.marga_normaliza_tel(v_d->>'phone') = v_tel)
       or (v_nom <> '' and public.marga_normaliza_nombre(concat_ws(' ', v_d->>'firstName', v_d->>'lastName')) = v_nom)) then
    raise exception 'Esa tarjeta no coincide con el cliente capturado.' using errcode = '42501';
  end if;
  if v_d->>'section' = 'ventas' then
    raise exception 'Una venta concretada no se sustituye.' using errcode = '42501';
  end if;

  for k in select jsonb_object_keys(p_cambio) loop
    if not (k = any (v_permitidos)) then
      raise exception 'Campo no permitido al sustituir: %', k using errcode = '42501';
    end if;
  end loop;
  if p_cambio ? 'createdBy' and p_cambio->>'createdBy' is distinct from v_yo then
    raise exception 'Al sustituir, la tarjeta solo puede quedar a tu nombre.' using errcode = '42501';
  end if;
  if (p_cambio ?| array['section', 'stage', 'order', 'llegoAColumna', 'fechaCancelacion'])
     and not (p_cambio->>'section' = 'procesos' and p_cambio->>'stage' = 'credito_por_subir'
              and v_d->>'section' in ('prospectos', 'cancelados')) then
    raise exception 'Al sustituir, la tarjeta solo puede pasar a Procesos.' using errcode = '42501';
  end if;
  if p_cambio ? 'fechaCancelacion' and (v_d->>'section' <> 'cancelados' or p_cambio->'fechaCancelacion' <> 'null'::jsonb) then
    raise exception 'Cambio no válido.' using errcode = '42501';
  end if;

  update public.marga_clients set data = data || p_cambio where id = p_id;
  return v_d || jsonb_build_object('id', p_id);
end $$;

-- Nombre de usuario de quien hace la petición (para la función de arriba).
create or replace function public.marga_usuario_nombre()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select u.data->>'username' from public.marga_users u where u.auth_id = auth.uid()
$$;

revoke all on function
  public.marga_puede_leer_cliente(jsonb),
  public.marga_usuario_nombre(),
  public.marga_buscar_duplicado(text, text),
  public.marga_sustituir_cliente(text, text, text, jsonb)
from public, anon;
grant execute on function
  public.marga_puede_leer_cliente(jsonb),
  public.marga_usuario_nombre(),
  public.marga_buscar_duplicado(text, text),
  public.marga_sustituir_cliente(text, text, text, jsonb)
to authenticated;
grant execute on function public.marga_normaliza_nombre(text), public.marga_normaliza_tel(text) to authenticated;
