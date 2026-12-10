-- Deshace supabase/marga_rls_vendedor.sql: marga_clients vuelve a la política de marga_auth_cierre.sql
-- (todo usuario de Marga lee y escribe todos los clientes). Las funciones se quedan: sin la política
-- nueva no cambian nada (el vendedor vuelve a ver todo y la app ya no las necesita).
drop policy if exists marga_clients_leer on public.marga_clients;
drop policy if exists marga_clients_crear on public.marga_clients;
drop policy if exists marga_clients_editar on public.marga_clients;
drop policy if exists marga_clients_borrar on public.marga_clients;
drop policy if exists marga_miembros on public.marga_clients;
create policy marga_miembros on public.marga_clients for all to authenticated
  using (public.marga_es_miembro()) with check (public.marga_es_miembro());
