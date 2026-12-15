-- F3 — transferência para humano e opt-out automáticos.
-- Roda quando uma mensagem de ENTRADA é gravada.

create or replace function public.detectar_handoff_optout()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_conv record;
  v_texto text;
begin
  if new.direcao <> 'entrada' or coalesce(new.conteudo, '') = '' then
    return new;
  end if;

  select workspace_id, contato, canal, status
  into v_conv
  from public.conversations
  where id = new.conversation_id;

  if v_conv is null then
    return new;
  end if;

  v_texto := lower(new.conteudo);

  -- Opt-out: bloqueia o contato e encerra a conversa
  if v_texto ~ '(^|[^a-z])(sair|parar|descadastrar|remover|nao quero receber)([^a-z]|$)' then
    insert into public.opt_outs (workspace_id, canal, contato, motivo)
    values (v_conv.workspace_id, v_conv.canal, v_conv.contato, 'pedido do cliente')
    on conflict (workspace_id, canal, contato) do nothing;

    update public.conversations
    set status = 'encerrada'
    where id = new.conversation_id;

    return new;
  end if;

  -- Handoff: deixa a IA responder esta mensagem e depois marca como pendente
  if v_texto ~ '(falar com|atendente|humano|pessoa|vendedor|consultor|suporte)' then
    update public.conversations
    set status = 'pendente'
    where id = new.conversation_id and status = 'aberta';

    insert into public.conversation_assignments
      (workspace_id, conversation_id, de, para, motivo)
    values
      (v_conv.workspace_id, new.conversation_id, 'ai', 'humano', 'pedido de atendimento humano');
  end if;

  return new;
end $$;

drop trigger if exists ao_inserir_mensagem_handoff on public.conversation_messages;
create trigger ao_inserir_mensagem_handoff
  after insert on public.conversation_messages
  for each row execute function public.detectar_handoff_optout();
