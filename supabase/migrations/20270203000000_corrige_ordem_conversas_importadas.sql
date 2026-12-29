-- Corrige a ordenação das conversas depois da importação de histórico.
-- Mensagens importadas carregam o created_at original; a conversa deve ser
-- ordenada pelo timestamp da última mensagem, e não pelo momento do import.
-- Também limpa nomes provisórios ruins ("Você" / LID) criados pela importação.

create or replace function public.tocar_updated_at()
returns trigger language plpgsql as $$
begin
  -- Atualizações comuns (sem tocar em updated_at) continuam usando now().
  -- Quando o caller/trigger define explicitamente um updated_at diferente,
  -- respeita o valor (ex.: conversa ordenada pelo timestamp da mensagem).
  if new.updated_at is not distinct from old.updated_at then
    new.updated_at = now();
  end if;
  return new;
end $$;

create or replace function public.tocar_conversa_na_mensagem()
returns trigger language plpgsql as $$
begin
  if coalesce(new.importada, false) then
    update public.conversations
    set updated_at = new.created_at
    where id = new.conversation_id
      and updated_at < new.created_at;
  else
    update public.conversations
    set updated_at = now()
    where id = new.conversation_id;
  end if;
  return new;
end $$;

-- Recoloca cada conversa que recebeu histórico no timestamp da sua última
-- mensagem (as conversas importadas antes tinham updated_at = momento do sync).
update public.conversations c
set updated_at = x.ultima
from (
  select conversation_id, max(created_at) as ultima
  from public.conversation_messages
  group by conversation_id
) x
where c.id = x.conversation_id
  and exists (
    select 1
    from public.conversation_messages m
    where m.conversation_id = c.id and m.importada = true
  );

-- Nomes provisórios vindos de pushName "Você" ou do próprio LID.
update public.leads l
set name = 'Contato WhatsApp'
where l.whatsapp_lid is not null
  and (l.name = 'Você' or l.name ~ '^[0-9]{8,}$')
  and exists (
    select 1
    from public.conversations c
    where c.lead_id = l.id
      and c.contato = l.whatsapp_lid
  );
