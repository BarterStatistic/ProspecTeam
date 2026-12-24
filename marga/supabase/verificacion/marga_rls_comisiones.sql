-- Pruebas de supabase/marga_rls_comisiones.sql (permisos por rol en comisiones y configuración).
-- Un solo bloque DO que termina con `raise exception 'PRUEBAS OK ...'`: el error final deshace todo lo que
-- insertó, así que no deja nada en producción.
-- Esperado: el único mensaje es "PRUEBAS OK"; cualquier otro es una aserción fallida.
-- Correr en el editor SQL de Supabase (como postgres), DESPUÉS de aplicar marga_rls_comisiones.sql.

do $$
declare
  u_ana uuid := 'a0000000-0000-4000-8000-00000000b001';
  u_beto uuid := 'a0000000-0000-4000-8000-00000000b002';
  u_promo uuid := 'a0000000-0000-4000-8000-00000000b003';
  u_admin uuid := 'a0000000-0000-4000-8000-00000000b004';
  u_nadie uuid := 'a0000000-0000-4000-8000-00000000b005';
  n int;
  r jsonb;
  d jsonb;
  ok boolean;
  s text;
begin
  -- ----- Datos de prueba (como postgres) -----
  insert into auth.users (id) values (u_ana), (u_beto), (u_promo), (u_admin), (u_nadie);
  insert into public.marga_users (id, data, auth_id) values
    ('zz-com-u-ana',   '{"username":"ZZ Com Ana","role":"vendedor"}', u_ana),
    ('zz-com-u-beto',  '{"username":"ZZ Com Beto","role":"vendedor"}', u_beto),
    ('zz-com-u-promo', '{"username":"ZZ Com Promo","role":"promotor"}', u_promo),
    ('zz-com-u-admin', '{"username":"ZZ Com Admin","role":"admin"}', u_admin);
  insert into public.marga_comisiones (id, data) values
    ('zz-com-ana',  '{"id":"zz-com-ana","vendedor":"ZZ Com Ana","clienteNombre":"ZZ Uno","comisionVendedor":100,"comisionPromotor":10,"netoAdmin":500,"comisionTotal":610,"comisionDinamo":610,"tasa":0.04,"montoBase":1000,"campoNuevo":1,"numeroVenta":1}'),
    ('zz-com-beto', '{"id":"zz-com-beto","vendedor":"ZZ Com Beto","clienteNombre":"ZZ Dos","comisionVendedor":200,"netoAdmin":900,"comisionTotal":1100,"numeroVenta":1,"pagado":true,"pagadoAt":5}');
  insert into public.marga_config (id, data) values ('zz-com-config', '{"tasa":1}');

  -- ----- Ana (vendedora) -----
  perform set_config('request.jwt.claims', json_build_object('sub', u_ana, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_ana::text, true);
  execute 'set local role authenticated';

  select count(*) into n from public.marga_comisiones;
  assert n = 0, format('Ana no lee la tabla directo, vio %s', n);
  r := public.marga_leer_comisiones();
  assert r->>'completo' = 'false', 'Ana recibe la lectura recortada';
  assert jsonb_array_length(r->'filas') = 1 and r->'filas'->0->>'id' = 'zz-com-ana', 'Ana recibe solo la suya';
  d := r->'filas'->0->'data';
  assert d->>'comisionVendedor' = '100' and d->>'numeroVenta' = '1', 'Ana ve su comisión';
  assert not (d ?| array['netoAdmin', 'comisionTotal', 'comisionDinamo', 'comisionPromotor', 'tasa', 'montoBase', 'campoNuevo']),
         'Ana no recibe la ganancia ni campos sin autorizar';

  update public.marga_comisiones set data = data || '{"comisionVendedor":9999}' where id = 'zz-com-ana';
  get diagnostics n = row_count;
  assert n = 0, 'Ana no edita su comisión';
  delete from public.marga_comisiones where id = 'zz-com-beto';
  get diagnostics n = row_count;
  assert n = 0, 'Ana no borra comisiones';
  foreach s in array array[
    $q$select public.marga_patch_many('marga_comisiones', '[{"id":"zz-com-ana","patch":{"comisionVendedor":9999}}]')$q$,
    $q$select public.marga_set_many('marga_comisiones', '[{"id":"zz-com-ana","comisionVendedor":9999}]')$q$,
    $q$insert into public.marga_comisiones (id, data) values ('zz-com-falsa', '{"vendedor":"ZZ Com Ana"}')$q$,
    $q$select public.marga_merge('marga_config', 'zz-com-config', '{"tasa":2}')$q$,
    $q$insert into public.marga_config (id, data) values ('zz-com-otra', '{}')$q$
  ] loop
    ok := false;
    begin execute s; exception when others then ok := true; end;
    assert ok, 'Ana no debe poder: ' || s;
  end loop;
  assert (select data->>'tasa' from public.marga_config where id = 'zz-com-config') = '1', 'Ana lee la configuración';
  execute 'reset role';

  -- ----- Promotor -----
  perform set_config('request.jwt.claims', json_build_object('sub', u_promo, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_promo::text, true);
  execute 'set local role authenticated';
  r := public.marga_leer_comisiones();
  assert r->>'completo' = 'true' and jsonb_array_length(r->'filas') >= 2, 'el promotor lee todas (numera la racha)';
  -- Como la app: upsert al facturar, patch al cambiar de promotor, corrección de una ya pagada.
  insert into public.marga_comisiones (id, data) values ('zz-com-nueva', '{"vendedor":"ZZ Com Beto","comisionVendedor":1}')
    on conflict (id) do update set data = excluded.data;
  perform public.marga_patch_many('marga_comisiones', '[{"id":"zz-com-ana","patch":{"promotor":"ZZ Com Promo","comisionPromotor":11}}]');
  insert into public.marga_comisiones (id, data)
    values ('zz-com-beto', '{"id":"zz-com-beto","vendedor":"ZZ Com Beto","comisionVendedor":210,"pagado":true,"pagadoAt":5}')
    on conflict (id) do update set data = excluded.data;
  assert (select data->>'comisionVendedor' from public.marga_comisiones where id = 'zz-com-beto') = '210', 'el promotor corrige una pagada';
  foreach s in array array[
    $q$select public.marga_patch_many('marga_comisiones', '[{"id":"zz-com-ana","patch":{"pagado":true,"pagadoAt":1}}]')$q$,
    $q$insert into public.marga_comisiones (id, data) values ('zz-com-pagada', '{"pagado":true}')$q$,
    $q$select public.marga_merge('marga_config', 'zz-com-config', '{"tasa":2}')$q$
  ] loop
    ok := false;
    begin execute s; exception when others then ok := true; end;
    assert ok, 'el promotor no debe poder: ' || s;
  end loop;
  delete from public.marga_comisiones where id = 'zz-com-ana';
  get diagnostics n = row_count;
  assert n = 0, 'el promotor no borra comisiones';
  execute 'reset role';

  -- ----- Admin -----
  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_admin::text, true);
  execute 'set local role authenticated';
  r := public.marga_leer_comisiones();
  assert r->>'completo' = 'true' and (r->'filas') @> '[{"id":"zz-com-ana","data":{"netoAdmin":500}}]', 'el admin ve la ganancia';
  perform public.marga_patch_many('marga_comisiones', '[{"id":"zz-com-ana","patch":{"pagado":true,"pagadoAt":1}}]');
  perform public.marga_merge('marga_config', 'zz-com-config', '{"tasa":2}');
  assert (select data->>'tasa' from public.marga_config where id = 'zz-com-config') = '2', 'el admin cambia la configuración';
  perform public.marga_delete_client('zz-com-no-existe', array['zz-com-nueva']);
  assert not exists (select 1 from public.marga_comisiones where id = 'zz-com-nueva'), 'el admin borra';
  execute 'reset role';

  -- ----- Sesión sin usuario de Marga -----
  perform set_config('request.jwt.claims', json_build_object('sub', u_nadie, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_nadie::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.marga_config;
  assert n = 0, 'quien no es miembro no lee la configuración';
  ok := false;
  begin perform public.marga_leer_comisiones(); exception when insufficient_privilege then ok := true; end;
  assert ok, 'quien no es miembro no lee comisiones';
  execute 'reset role';

  -- ----- Llave pública sin sesión -----
  execute 'set local role anon';
  ok := false;
  begin perform public.marga_leer_comisiones(); exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon no lee comisiones';
  execute 'reset role';

  raise exception 'PRUEBAS OK (todo se deshace)';
end $$;
