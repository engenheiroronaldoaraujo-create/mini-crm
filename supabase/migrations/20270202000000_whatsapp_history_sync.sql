-- Sincronização de histórico do WhatsApp (Evolution).
-- Mensagens importadas do histórico são marcadas com `importada = true` e não
-- disparam handoff/opt-out nem eventos de lead (first_response/lead_replied).

alter table public.conversation_messages
  add column if not exists importada boolean not null default false;

alter table public.whatsapp_instances
  add column if not exists history_synced_at timestamptz;

create or replace function public.detectar_handoff_optout()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_conv record;
  v_texto text;
begin
  if coalesce(new.importada, false) then
    return new;
  end if;
  if new.direcao <> 'entrada' or coalesce(new.conteudo, '') = '' then
    return new;
  end if;

  select workspace_id, contato, canal, status
  into v_conv
  from public.conversations
  where id = new.conversation_id;

  if v_conv is null then return new; end if;

  v_texto := translate(
    lower(new.conteudo),
    'áàâãäéèêëíìîïóòôõöúùûüçñ',
    'aaaaaeeeeiiiiooooouuuucn'
  );

  if v_texto ~ '(^|[^a-z])(sair|parar|descadastrar|remover meu numero|nao quero receber|nao quero mais receber|nao quero mais contato|nao me envie|me tira da lista|bloquear contato)([^a-z]|$)' then
    insert into public.opt_outs (workspace_id, canal, contato, motivo)
    values (v_conv.workspace_id, v_conv.canal, v_conv.contato, 'pedido do cliente')
    on conflict (workspace_id, canal, contato) do nothing;

    update public.conversations set status = 'encerrada' where id = new.conversation_id;
    return new;
  end if;

  if v_texto ~ '(falar com|atendente|humano|pessoa|vendedor|consultor|suporte)'
     and v_conv.status = 'aberta' then
    update public.conversations
    set status = 'pendente'
    where id = new.conversation_id and status = 'aberta';

    insert into public.conversation_assignments
      (workspace_id, conversation_id, de, para, motivo)
    values
      (v_conv.workspace_id, new.conversation_id, 'ai', 'humano', 'pedido de atendimento humano');
  end if;

  return new;
end;
$$;

create or replace function public.ao_inserir_mensagem_conversa()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_lead uuid; v_workspace uuid; v_contato timestamptz; v_confirmed boolean;
begin
  if coalesce(new.importada, false) then
    return new;
  end if;
  select c.lead_id, c.workspace_id, l.first_contact_at into v_lead, v_workspace, v_contato
  from public.conversations c
  join public.leads l on l.id = c.lead_id and l.workspace_id = c.workspace_id
  where c.id = new.conversation_id;

  if new.direcao = 'saida' and v_lead is not null then
    v_confirmed := new.delivery_status in ('sent', 'delivered', 'read');
    if tg_op = 'UPDATE' and v_confirmed then
      v_confirmed := old.delivery_status not in ('sent', 'delivered', 'read');
    end if;

    if v_confirmed and v_contato is null then
      update public.leads
      set first_contact_at = coalesce(first_contact_at, new.created_at)
      where id = v_lead and workspace_id = v_workspace;

      insert into public.lead_events (workspace_id, lead_id, event_type, metadata)
      values (v_workspace, v_lead, 'first_response', jsonb_build_object('tipo', new.tipo, 'message_id', new.message_id));
    end if;
  elsif new.direcao = 'entrada' and v_lead is not null and tg_op = 'INSERT' then
    insert into public.lead_events (workspace_id, lead_id, event_type, metadata)
    values (v_workspace, v_lead, 'lead_replied', jsonb_build_object('message_id', new.message_id));
  end if;
  return new;
end;
$$;
