-- Reversa de 009: devuelve a la memoria los textos originales y quita la función y la tabla.
-- Antes, desconecta "Rescatar herramientas" en el flujo de Alex.
update public.n8n_chat_histories h set message = l.original
from (select distinct on (chat_id) chat_id, original from public.alex_memoria_limpiada order by chat_id, id) l
where h.id = l.chat_id;
drop function public.alex_rescate_memoria(text, text, text);
drop table public.alex_memoria_limpiada;
