-- Pruebas de supabase/marga_rls_vendedor.sql (cada vendedor lee solo sus clientes).
-- Un solo bloque DO que termina con `raise exception 'PRUEBAS OK ...'`: el error final deshace todo lo que
-- insertó (usuarios, clientes y avisos de pg_net en cola), así que no deja nada en producción.
-- Esperado: el único mensaje es "PRUEBAS OK"; cualquier otro es una aserción fallida.
-- Correr en el editor SQL de Supabase (como postgres), DESPUÉS de aplicar marga_rls_vendedor.sql.

do $$
declare
  u_ana uuid := 'a0000000-0000-4000-8000-00000000a001';
  u_beto uuid := 'a0000000-0000-4000-8000-00000000a002';
  u_promo uuid := 'a0000000-0000-4000-8000-00000000a003';
  u_admin uuid := 'a0000000-0000-4000-8000-00000000a004';
  u_nadie uuid := 'a0000000-0000-4000-8000-00000000a005';
  n int;
  r jsonb;
  ok boolean;
begin
  -- ----- Datos de prueba (como postgres) -----
  insert into auth.users (id) values (u_ana), (u_beto), (u_promo), (u_admin), (u_nadie);
  insert into public.marga_users (id, data, auth_id) values
    ('zz-prueba-u-ana',   '{"username":"ZZ Prueba Ána","role":"vendedor"}', u_ana),
    ('zz-prueba-u-beto',  '{"username":"ZZ Prueba Beto","role":"vendedor"}', u_beto),
    ('zz-prueba-u-promo', '{"username":"ZZ Prueba Promo","role":"promotor"}', u_promo),
    ('zz-prueba-u-admin', '{"username":"ZZ Prueba Admin","role":"admin"}', u_admin);
  insert into public.marga_clients (id, data) values
    ('zz-prueba-ana-pros',   '{"section":"prospectos","stage":"primer_contacto","createdBy":"ZZ Prueba Ána","firstName":"ZZ Uno","lastName":"Prueba","phone":"8449990001"}'),
    ('zz-prueba-ana-pts',    '{"section":"procesos","stage":"credito_por_subir","createdBy":"ZZ Prueba Beto","prospectTeamSeller":" zz prueba ana ","firstName":"ZZ Dos","lastName":"Prueba","phone":"8449990002"}'),
    ('zz-prueba-beto-pros',  '{"section":"prospectos","stage":"primer_contacto","createdBy":"ZZ Prueba Beto","firstName":"ZZ Tres","lastName":"Pruébá","phone":"(844) 999-0003","notes":"Llegó"}'),
    ('zz-prueba-beto-canc',  '{"section":"cancelados","stage":"","createdBy":"ZZ Prueba Beto","firstName":"ZZ Cuatro","lastName":"Prueba","phone":"8449990004"}'),
    ('zz-prueba-beto-proc',  '{"section":"procesos","stage":"credito_por_subir","createdBy":"ZZ Prueba Beto","firstName":"ZZ Cinco","lastName":"Prueba","phone":"8449990005"}'),
    ('zz-prueba-beto-venta', '{"section":"ventas","stage":"","createdBy":"ZZ Prueba Beto","firstName":"ZZ Seis","lastName":"Prueba","phone":"8449990006"}'),
    ('zz-prueba-sin-dueno',  '{"section":"prospectos","stage":"primer_contacto","createdBy":"","firstName":"ZZ Siete","lastName":"Prueba","phone":"8449990007"}'),
    ('zz-prueba-alex',       '{"section":"prospectos","stage":"primer_contacto","createdBy":"ZZ Prueba Beto","origen":"alex","firstName":"ZZ Ocho","lastName":"Prueba","phone":"8449990008"}');

  -- Normalización
  assert public.marga_normaliza_nombre('  ÁNA   María  ') = 'ana maria', 'normaliza nombre';
  assert public.marga_normaliza_tel('(844) 999-0003') = '8449990003', 'normaliza teléfono';

  -- ----- Ana (vendedora) -----
  perform set_config('request.jwt.claims', json_build_object('sub', u_ana, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_ana::text, true);
  execute 'set local role authenticated';

  select count(*) into n from public.marga_clients where id like 'zz-prueba-%';
  assert n = 3, format('Ana ve 3 (suya, por Vendedor Prospect Team y la venta de Beto), vio %s', n);
  assert exists (select 1 from public.marga_clients where id = 'zz-prueba-ana-pros'), 'Ana ve su prospecto';
  assert exists (select 1 from public.marga_clients where id = 'zz-prueba-ana-pts'), 'Ana ve el de Vendedor Prospect Team';
  assert exists (select 1 from public.marga_clients where id = 'zz-prueba-beto-venta'), 'Ana ve las ventas de todos';
  assert not exists (select 1 from public.marga_clients where id = 'zz-prueba-beto-pros'), 'Ana NO ve el prospecto de Beto';
  assert not exists (select 1 from public.marga_clients where id = 'zz-prueba-beto-canc'), 'Ana NO ve el cancelado de Beto';
  assert not exists (select 1 from public.marga_clients where id = 'zz-prueba-sin-dueno'), 'Ana NO ve los sin dueño';

  -- No puede editar ni borrar lo que no ve
  update public.marga_clients set data = data || '{"notes":"x"}' where id = 'zz-prueba-beto-pros';
  get diagnostics n = row_count;
  assert n = 0, 'Ana no edita el prospecto de Beto';
  delete from public.marga_clients where id = 'zz-prueba-beto-canc';
  get diagnostics n = row_count;
  assert n = 0, 'Ana no borra el cancelado de Beto';
  ok := false;
  begin
    perform public.marga_patch_many('marga_clients', '[{"id":"zz-prueba-beto-pros","patch":{"notes":"x"}}]');
  exception when others then ok := true;
  end;
  assert ok, 'marga_patch_many sobre una tarjeta ajena falla';

  -- Sus tarjetas sí: crear, mover a Procesos y a Ventas
  perform public.marga_set_many('marga_clients', '[{"id":"zz-prueba-ana-nuevo","section":"prospectos","stage":"primer_contacto","createdBy":"ZZ Prueba Ána","firstName":"ZZ Nueve","phone":"8449990009"}]');
  perform public.marga_patch_many('marga_clients', '[{"id":"zz-prueba-ana-pros","patch":{"section":"procesos","stage":"credito_por_subir"}}]');
  perform public.marga_patch_many('marga_clients', '[{"id":"zz-prueba-ana-pros","patch":{"section":"ventas","stage":""}}]');
  assert exists (select 1 from public.marga_clients where id = 'zz-prueba-ana-nuevo'), 'Ana crea un cliente';
  assert (select data->>'section' from public.marga_clients where id = 'zz-prueba-ana-pros') = 'ventas', 'Ana mueve el suyo hasta Ventas';

  -- Aviso de duplicado: encuentra tarjetas que Ana no ve
  r := public.marga_buscar_duplicado('844 999 0003', '');
  assert r->'duplicado'->'client'->>'id' = 'zz-prueba-beto-pros', 'duplicado por teléfono: ' || coalesce(r::text, 'null');
  assert r->'duplicado'->>'reason' = 'teléfono', 'razón teléfono';
  assert r->'alex' = 'null'::jsonb, 'sin tarjeta de Alex';
  r := public.marga_buscar_duplicado('', 'zz tres  PRUEBA');
  assert r->'duplicado'->'client'->>'id' = 'zz-prueba-beto-pros' and r->'duplicado'->>'reason' = 'nombre', 'duplicado por nombre';
  r := public.marga_buscar_duplicado('8449990003', 'ZZ Tres Prueba');
  assert r->'duplicado'->>'reason' = 'nombre y teléfono', 'duplicado por ambos';
  r := public.marga_buscar_duplicado('8449990008', 'Otro');
  assert r->'alex'->>'id' = 'zz-prueba-alex', 'tarjeta de Alex con el mismo teléfono';
  r := public.marga_buscar_duplicado('1111111111', 'nadie se llama así zz');
  assert r->'duplicado' = 'null'::jsonb and r->'alex' = 'null'::jsonb, 'sin coincidencias';

  -- Sustituir una tarjeta ajena: con la prueba de captura, solo a su nombre y solo a Procesos
  ok := false;
  begin
    perform public.marga_sustituir_cliente('zz-prueba-beto-pros', '8441112222', 'Otro Nombre', '{"motorcycles":"U5"}');
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'sustituir sin coincidir falla';
  ok := false;
  begin
    perform public.marga_sustituir_cliente('zz-prueba-beto-pros', '8449990003', '', '{"createdBy":"ZZ Prueba Promo"}');
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'sustituir a nombre de otro falla';
  ok := false;
  begin
    perform public.marga_sustituir_cliente('zz-prueba-beto-pros', '8449990003', '', '{"comisionId":"x"}');
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'sustituir un campo no permitido falla';
  ok := false;
  begin
    perform public.marga_sustituir_cliente('zz-prueba-beto-pros', '8449990003', '', '{"section":"ventas","stage":""}');
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'sustituir no manda a Ventas';
  ok := false;
  begin
    perform public.marga_sustituir_cliente('zz-prueba-beto-venta', '8449990006', '', '{"motorcycles":"U5"}');
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'una venta no se sustituye';

  r := public.marga_sustituir_cliente('zz-prueba-beto-pros', '8449990003', 'ZZ Tres Prueba',
    '{"createdBy":"ZZ Prueba Ána","motorcycles":"U5","notes":"Llegó\nLo cerró Ana","section":"procesos","stage":"credito_por_subir","order":0,"llegoAColumna":1,"updatedAt":1}');
  assert r->>'createdBy' = 'ZZ Prueba Beto' and r->>'id' = 'zz-prueba-beto-pros', 'regresa la tarjeta como estaba';
  assert exists (select 1 from public.marga_clients where id = 'zz-prueba-beto-pros'
                  and data->>'createdBy' = 'ZZ Prueba Ána' and data->>'section' = 'procesos' and data->>'motorcycles' = 'U5'),
         'después de sustituir, Ana la ve a su nombre en Procesos';
  ok := false;
  begin
    perform public.marga_sustituir_cliente('zz-prueba-beto-canc', '8449990004', '', '{"section":"procesos","stage":"credito_por_subir","fechaCancelacion":"2026-01-01"}');
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'fechaCancelacion solo se puede borrar';
  r := public.marga_sustituir_cliente('zz-prueba-beto-canc', '8449990004', '',
    '{"createdBy":"ZZ Prueba Ána","section":"procesos","stage":"credito_por_subir","fechaCancelacion":null}');
  assert exists (select 1 from public.marga_clients where id = 'zz-prueba-beto-canc' and data->>'section' = 'procesos'),
         'un cancelado ajeno se sustituye y pasa a Procesos';
  execute 'reset role';

  -- ----- Promotor y admin ven todo -----
  perform set_config('request.jwt.claims', json_build_object('sub', u_promo, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_promo::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.marga_clients where id like 'zz-prueba-%';
  assert n = 9, format('el promotor ve las 9, vio %s', n);
  -- El promotor saca una tarjeta de Procesos (Moto entregada / cancelar): no se le pierde a la mitad
  perform public.marga_patch_many('marga_clients', '[{"id":"zz-prueba-beto-proc","patch":{"section":"cancelados","stage":""}}]');
  assert (select data->>'section' from public.marga_clients where id = 'zz-prueba-beto-proc') = 'cancelados', 'el promotor cancela';
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', u_admin, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_admin::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.marga_clients where id like 'zz-prueba-%';
  assert n = 9, format('el admin ve las 9, vio %s', n);
  execute 'reset role';

  -- ----- Beto ya no ve las que sustituyó Ana -----
  perform set_config('request.jwt.claims', json_build_object('sub', u_beto, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_beto::text, true);
  execute 'set local role authenticated';
  assert not exists (select 1 from public.marga_clients where id = 'zz-prueba-beto-pros'), 'Beto ya no ve la que tomó Ana';
  assert exists (select 1 from public.marga_clients where id = 'zz-prueba-ana-pts'), 'Beto sigue viendo la que registró (createdBy)';
  execute 'reset role';

  -- ----- Una sesión que no es de Marga no ve nada -----
  perform set_config('request.jwt.claims', json_build_object('sub', u_nadie, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u_nadie::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.marga_clients;
  assert n = 0, format('sin usuario de Marga no se ve nada, vio %s', n);
  ok := false;
  begin
    perform public.marga_buscar_duplicado('8449990003', '');
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'sin usuario de Marga no se busca';
  execute 'reset role';

  raise exception 'PRUEBAS OK (marga_rls_vendedor)';
end $$;
