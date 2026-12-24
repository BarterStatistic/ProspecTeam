-- Vuelve atrás supabase/marga_rls_comisiones.sql: deja la política `marga_miembros` de marga_auth_cierre.sql
-- en comisiones y configuración. Conserva marga_leer_comisiones(): la versión publicada de Marga la usa.

begin;

drop trigger if exists marga_comisiones_guard on public.marga_comisiones;
drop function if exists public.marga_comisiones_guard();

drop policy if exists marga_comisiones_leer on public.marga_comisiones;
drop policy if exists marga_comisiones_crear on public.marga_comisiones;
drop policy if exists marga_comisiones_editar on public.marga_comisiones;
drop policy if exists marga_comisiones_borrar on public.marga_comisiones;
drop policy if exists marga_miembros on public.marga_comisiones;
create policy marga_miembros on public.marga_comisiones for all to authenticated
  using (public.marga_es_miembro()) with check (public.marga_es_miembro());

drop policy if exists marga_config_leer on public.marga_config;
drop policy if exists marga_config_crear on public.marga_config;
drop policy if exists marga_config_editar on public.marga_config;
drop policy if exists marga_config_borrar on public.marga_config;
drop policy if exists marga_miembros on public.marga_config;
create policy marga_miembros on public.marga_config for all to authenticated
  using (public.marga_es_miembro()) with check (public.marga_es_miembro());

commit;
