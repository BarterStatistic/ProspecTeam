-- Limpia de la memoria de Alex el texto interno que escribió en vez de ejecutar la herramienta,
-- para que no lo repita. Guarda el original y responde qué herramientas sí ejecutó en ese turno.
create table public.alex_memoria_limpiada (
  id bigint generated always as identity primary key,
  chat_id integer not null,
  session_id text not null,
  original jsonb not null,
  limpiado_en timestamptz not null default now()
);
alter table public.alex_memoria_limpiada enable row level security;
revoke all on public.alex_memoria_limpiada from anon, authenticated;
grant select, insert on public.alex_memoria_limpiada to service_role;

create function public.alex_rescate_memoria(p_conversation_id text, p_original text, p_limpio text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_id integer;
  v_msg jsonb;
  v_humano integer;
  v_tools jsonb;
begin
  select h.id, h.message into v_id, v_msg
  from public.n8n_chat_histories h
  where h.session_id = p_conversation_id
    and h.message->>'type' = 'ai'
    and btrim(h.message->>'content', E' \n\r\t') = btrim(p_original, E' \n\r\t')
  order by h.id desc limit 1;

  select max(h.id) into v_humano
  from public.n8n_chat_histories h
  where h.session_id = p_conversation_id and h.message->>'type' = 'human'
    and (v_id is null or h.id < v_id);

  select coalesce(jsonb_agg(distinct h.message->>'name'), '[]'::jsonb) into v_tools
  from public.n8n_chat_histories h
  where h.session_id = p_conversation_id and h.message->>'type' = 'tool'
    and h.id > coalesce(v_humano, 0) and (v_id is null or h.id < v_id);

  if v_id is not null and btrim(coalesce(p_limpio, '')) <> '' and p_limpio <> p_original then
    insert into public.alex_memoria_limpiada (chat_id, session_id, original)
    values (v_id, p_conversation_id, v_msg);
    update public.n8n_chat_histories
    set message = jsonb_set(message, '{content}', to_jsonb(p_limpio)) where id = v_id;
  end if;
  return jsonb_build_object('limpiado', v_id, 'ejecutadas', v_tools);
end $$;
revoke all on function public.alex_rescate_memoria(text, text, text) from public, anon, authenticated;
grant execute on function public.alex_rescate_memoria(text, text, text) to service_role;
