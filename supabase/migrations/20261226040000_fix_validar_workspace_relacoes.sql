-- Corrige trigger genérico: NEW.assigned_to não existe em tabelas como
-- ai_agent_versions/ai_agent_knowledge e o PL/pgSQL resolve campos de NEW
-- ao compilar a expressão do IF, mesmo com curto-circuito.
-- Usa to_jsonb(NEW) para acessar assigned_to somente em appointments.

create or replace function public.validar_workspace_relacoes()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_validar_responsavel boolean := false;
begin
  if tg_table_name in ('conversations', 'appointments', 'call_records', 'follow_ups') then
    if new.lead_id is not null and not exists (
      select 1 from public.leads where id = new.lead_id and workspace_id = new.workspace_id
    ) then
      raise exception 'Lead não pertence ao workspace informado.';
    end if;
  end if;

  if tg_table_name in ('conversation_messages', 'conversation_participants', 'conversation_assignments') then
    if not exists (
      select 1 from public.conversations where id = new.conversation_id and workspace_id = new.workspace_id
    ) then
      raise exception 'Conversa não pertence ao workspace informado.';
    end if;
  end if;

  if tg_table_name in ('ai_agent_versions', 'ai_agent_knowledge') then
    if not exists (
      select 1 from public.ai_agents where id = new.agent_id and workspace_id = new.workspace_id
    ) then
      raise exception 'Agente não pertence ao workspace informado.';
    end if;
  end if;

  if tg_table_name in ('call_transcriptions', 'call_events') then
    if not exists (
      select 1 from public.call_records where id = new.call_id and workspace_id = new.workspace_id
    ) then
      raise exception 'Chamada não pertence ao workspace informado.';
    end if;
  end if;

  if tg_table_name = 'lead_tags' then
    if not exists (select 1 from public.leads where id = new.lead_id and workspace_id = new.workspace_id)
       or not exists (select 1 from public.tags where id = new.tag_id and workspace_id = new.workspace_id) then
      raise exception 'Lead ou etiqueta não pertence ao workspace informado.';
    end if;
  end if;

  if tg_table_name = 'appointments' and to_jsonb(new)->>'assigned_to' is not null then
    if tg_op = 'INSERT' then
      v_validar_responsavel := true;
    elsif (to_jsonb(new)->>'assigned_to') is distinct from (to_jsonb(old)->>'assigned_to') then
      v_validar_responsavel := true;
    end if;

    if v_validar_responsavel and not exists (
      select 1 from public.workspace_members
      where workspace_id = new.workspace_id
        and user_id = (to_jsonb(new)->>'assigned_to')::uuid
        and active
    ) then
      raise exception 'Responsável não é membro ativo do workspace.';
    end if;
  end if;

  return new;
end;
$$;
