-- Realtime de las acciones de Bartersito en «Por decidir hoy» (Fase 3 del plan de Bartersito, 2026-12-04).
-- PENDIENTE de aplicar (proyecto ehyqexzaauvjoioafqdz, nunca la base de Dinamo). Opcional: sin esto la bandeja
-- funciona igual, solo que lo que se decide en Telegram se ve en Marga al recargar y no al instante.
--
-- Requiere sql/051_bartersito_acciones.sql del repo de la agencia (tabla public.bartersito_acciones, RLS prendido,
-- sin permisos para anon ni authenticated). Mismo patrón que marga_centro_de_mando.sql: lectura solo para el
-- administrador (Realtime respeta RLS) y la tabla en la publicación supabase_realtime. Vendedores y promotores
-- siguen sin ver nada; la bandeja sigue saliendo de marga_por_decidir(), que no trae tokens.
--
-- Para quitarlo: drop policy marga_admin_lee on public.bartersito_acciones;
-- revoke select on public.bartersito_acciones from authenticated;
-- alter publication supabase_realtime drop table public.bartersito_acciones;

grant select on public.bartersito_acciones to authenticated;
drop policy if exists marga_admin_lee on public.bartersito_acciones;
create policy marga_admin_lee on public.bartersito_acciones for select to authenticated using (public.marga_rol() = 'admin');

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bartersito_acciones') then
    alter publication supabase_realtime add table public.bartersito_acciones;
  end if;
end $$;
