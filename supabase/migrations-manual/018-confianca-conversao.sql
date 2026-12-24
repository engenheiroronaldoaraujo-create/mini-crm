-- P0 + núcleo de conversão do AtendaTop.
-- Endurece isolamento multi-tenant, corrige histórico/relatórios, adiciona
-- atribuição de anúncios, eventos do funil, configurações de implantação,
-- agenda por responsável e controle de entrega das mensagens.

-- ============================================================
-- 1. Helpers de autorização sempre vinculados ao workspace atual
-- ============================================================
create or replace function public.workspace_do_usuario()
returns uuid language sql stable security definer set search_path = public as $$
  select workspace_id
  from public.workspace_members
  where user_id = auth.uid() and active
  order by (role = 'owner') asc, created_at desc
  limit 1
$$;

create or replace function public.meu_papel()
returns text language sql stable security definer set search_path = public as $$
  select role
  from public.workspace_members
  where user_id = auth.uid()
    and active
    and workspace_id = public.workspace_do_usuario()
  limit 1
$$;

create or replace function public.pode_escrever_no_workspace()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() in ('owner', 'admin', 'vendedor'), false)
$$;

create or replace function public.pode_gerenciar_workspace()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() in ('owner', 'admin'), false)
$$;

-- Remove policies legadas que admitiam acesso por user_id ou papel em outro workspace.
drop policy if exists "minhas etiquetas" on public.tags;
drop policy if exists "minhas relacoes lead-etiqueta" on public.lead_tags;
drop policy if exists "meus follow-ups" on public.follow_ups;
drop policy if exists "meu historico de estagio" on public.stage_history;
drop policy if exists "meus pipelines" on public.pipelines;

-- Handoff e opt-out também reconhecem texto acentuado.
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

-- Workspace e membros: leitura do workspace atual; gestão apenas owner/admin.
drop policy if exists "meu workspace" on public.workspaces;
create policy "workspace leitura" on public.workspaces
  for select using (id = public.workspace_do_usuario());
drop policy if exists "workspace gestao" on public.workspaces;
create policy "workspace gestao" on public.workspaces
  for update using (id = public.workspace_do_usuario() and public.pode_gerenciar_workspace())
  with check (id = public.workspace_do_usuario() and public.pode_gerenciar_workspace());

create or replace function public.proteger_workspace_campos()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.owner_id is distinct from old.owner_id then
    raise exception 'A propriedade do workspace não pode ser alterada por esta operação.';
  end if;
  return new;
end;
$$;

drop trigger if exists proteger_workspace_campos on public.workspaces;
create trigger proteger_workspace_campos
  before update on public.workspaces
  for each row execute function public.proteger_workspace_campos();

drop policy if exists "membros do meu workspace" on public.workspace_members;
create policy "membros do meu workspace" on public.workspace_members
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "gestao de membros" on public.workspace_members;
create policy "gestao de membros" on public.workspace_members
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace());

drop policy if exists "convites do workspace" on public.workspace_invites;
create policy "convites do workspace" on public.workspace_invites
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace());

create or replace function public.proteger_owner_workspace()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.role = 'owner' and exists (
      select 1 from public.workspace_members where workspace_id = new.workspace_id
    ) then
      raise exception 'O workspace já possui proprietário.';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.role = 'owner' and auth.uid() is not null then
      raise exception 'O proprietário não pode ser alterado ou removido por esta operação.';
    end if;
    return old;
  end if;

  if auth.uid() is not null and old.role = 'owner' then
    raise exception 'O proprietário não pode ser alterado ou removido por esta operação.';
  end if;

  if auth.uid() is not null and new.role = 'owner' and old.role <> 'owner' then
    raise exception 'A propriedade do workspace não pode ser promovida por esta operação.';
  end if;

  return new;
end;
$$;

drop trigger if exists proteger_owner_workspace on public.workspace_members;
create trigger proteger_owner_workspace
  before insert or update or delete on public.workspace_members
  for each row execute function public.proteger_owner_workspace();

-- ============================================================
-- 2. Configurações de implantação e conexões WhatsApp por workspace
-- ============================================================
create table if not exists public.workspace_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  monthly_ai_cost_usd numeric(12,2) not null default 25 check (monthly_ai_cost_usd >= 0),
  monthly_voice_minutes integer not null default 60 check (monthly_voice_minutes >= 0),
  monthly_messages integer not null default 500 check (monthly_messages >= 0),
  timezone text not null default 'America/Sao_Paulo',
  recording_retention_days integer not null default 30 check (recording_retention_days between 1 and 3650),
  disclosure_text text not null default 'Você está falando com um assistente virtual. Esta conversa pode ser registrada para atendimento e qualidade.',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.whatsapp_instances (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  instancia text not null unique,
  rotulo text,
  modo text not null default 'controlled' check (modo in ('controlled', 'official')),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.marketing_spend (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  campaign_id text,
  campaign_name text not null default 'Sem campanha',
  period_start date not null,
  period_end date not null,
  amount numeric(12,2) not null check (amount >= 0),
  source text not null default 'manual',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_end >= period_start)
);

create index if not exists marketing_spend_ws_idx on public.marketing_spend (workspace_id, period_start);
create index if not exists whatsapp_instances_ws_idx on public.whatsapp_instances (workspace_id);

alter table public.workspace_settings enable row level security;
alter table public.whatsapp_instances enable row level security;
alter table public.marketing_spend enable row level security;

drop policy if exists "workspace leitura workspace_settings" on public.workspace_settings;
create policy "workspace leitura workspace_settings" on public.workspace_settings
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace gestao workspace_settings" on public.workspace_settings;
create policy "workspace gestao workspace_settings" on public.workspace_settings
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace());

drop policy if exists "workspace leitura whatsapp_instances" on public.whatsapp_instances;
create policy "workspace leitura whatsapp_instances" on public.whatsapp_instances
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace gestao whatsapp_instances" on public.whatsapp_instances;
create policy "workspace gestao whatsapp_instances" on public.whatsapp_instances
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace());

drop policy if exists "workspace leitura marketing_spend" on public.marketing_spend;
create policy "workspace leitura marketing_spend" on public.marketing_spend
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace gestao marketing_spend" on public.marketing_spend;
create policy "workspace gestao marketing_spend" on public.marketing_spend
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace());

drop trigger if exists ao_inserir_workspace_settings_workspace on public.workspace_settings;
create trigger ao_inserir_workspace_settings_workspace before insert on public.workspace_settings
  for each row execute function public.definir_workspace_padrao();
drop trigger if exists ao_inserir_whatsapp_instances_workspace on public.whatsapp_instances;
create trigger ao_inserir_whatsapp_instances_workspace before insert on public.whatsapp_instances
  for each row execute function public.definir_workspace_padrao();
drop trigger if exists ao_inserir_marketing_spend_workspace on public.marketing_spend;
create trigger ao_inserir_marketing_spend_workspace before insert on public.marketing_spend
  for each row execute function public.definir_workspace_padrao();

-- ============================================================
-- 3. Atribuição de anúncios, qualificação e snapshots de fechamento
-- ============================================================
alter table public.leads
  add column if not exists campaign_id text,
  add column if not exists campaign_name text,
  add column if not exists adset_id text,
  add column if not exists adset_name text,
  add column if not exists ad_id text,
  add column if not exists ad_name text,
  add column if not exists ad_title text,
  add column if not exists ad_description text,
  add column if not exists ad_source text,
  add column if not exists click_id text,
  add column if not exists leadgen_id text,
  add column if not exists qualified boolean not null default false,
  add column if not exists qualification_score integer check (qualification_score between 0 and 100),
  add column if not exists qualified_at timestamptz,
  add column if not exists first_contact_at timestamptz,
  add column if not exists closed_at timestamptz,
  add column if not exists lost_at timestamptz,
  add column if not exists closed_value numeric(12,2),
  add column if not exists phone_last10 text generated always as (
    right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 10)
  ) stored;

create index if not exists leads_campaign_idx on public.leads (workspace_id, campaign_id);
create index if not exists leads_created_ws_idx on public.leads (workspace_id, created_at desc);
create index if not exists leads_qualified_idx on public.leads (workspace_id, qualified, qualified_at);
create index if not exists leads_phone_last10_idx on public.leads (workspace_id, phone_last10);

update public.leads
set first_contact_at = ai_contacted_at
where first_contact_at is null and ai_contacted_at is not null;

update public.leads
set qualified = true, qualified_at = coalesce(qualified_at, created_at)
where qualified = false and status in ('negotiation', 'closed');

update public.leads
set closed_at = coalesce(closed_at, created_at), closed_value = coalesce(closed_value, value)
where status = 'closed' and closed_at is null;

update public.leads
set lost_at = coalesce(lost_at, created_at)
where status = 'lost' and lost_at is null;

-- ============================================================
-- 4. Eventos estruturados do funil
-- ============================================================
create table if not exists public.lead_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  event_type text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists lead_events_lead_idx on public.lead_events (lead_id, created_at);
create index if not exists lead_events_ws_idx on public.lead_events (workspace_id, event_type, created_at);

alter table public.lead_events enable row level security;
drop policy if exists "workspace leitura lead_events" on public.lead_events;
create policy "workspace leitura lead_events" on public.lead_events
  for select using (
    exists (
      select 1 from public.leads l
      where l.id = lead_events.lead_id
        and l.workspace_id = public.workspace_do_usuario()
        and (
          public.meu_papel() in ('owner', 'admin')
          or l.assigned_to = auth.uid()
          or l.assigned_to is null
        )
    )
  );

drop trigger if exists ao_inserir_lead_events_workspace on public.lead_events;
create trigger ao_inserir_lead_events_workspace before insert on public.lead_events
  for each row execute function public.definir_workspace_padrao();

create or replace function public.registrar_evento_lead(
  p_workspace uuid,
  p_lead uuid,
  p_evento text,
  p_metadata jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_workspace is null or p_lead is null then return; end if;
  insert into public.lead_events (workspace_id, lead_id, event_type, metadata)
  values (p_workspace, p_lead, p_evento, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

revoke all on function public.registrar_evento_lead(uuid, uuid, text, jsonb) from public, anon, authenticated;

-- Histórico e timestamps passam a ser responsabilidade do banco, cobrindo
-- kanban, edição do lead, lote, webhook e serviço de voz.
create or replace function public.ao_mudar_status_lead()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if new.status <> 'new' and new.first_contact_at is null then
      new.first_contact_at := now();
    end if;

    if new.status = 'negotiation' and coalesce(new.qualified, false) = false then
      new.qualified := true;
      new.qualified_at := now();
    end if;

    if new.status = 'closed' then
      new.closed_at := now();
      new.closed_value := coalesce(new.value, 0);
      new.lost_at := null;
    elsif new.status = 'lost' then
      new.lost_at := now();
      new.closed_at := null;
      new.closed_value := null;
    else
      new.closed_at := null;
      new.closed_value := null;
      new.lost_at := null;
    end if;

    if coalesce(current_setting('app.historico_automatico', true), '') <> '1' then
      insert into public.stage_history (user_id, workspace_id, lead_id, de, para)
      values (coalesce(auth.uid(), new.user_id), new.workspace_id, new.id, old.status, new.status);
    end if;
  end if;

  if new.qualified is distinct from old.qualified then
    new.qualified_at := case when new.qualified then now() else null end;
  end if;

  if new.ai_contacted_at is distinct from old.ai_contacted_at
     and new.ai_contacted_at is not null
     and new.first_contact_at is null then
    new.first_contact_at := new.ai_contacted_at;
  end if;

  return new;
end;
$$;

drop trigger if exists antes_de_mudar_status_lead on public.leads;
create trigger antes_de_mudar_status_lead
  before update on public.leads
  for each row execute function public.ao_mudar_status_lead();

create or replace function public.ao_inserir_lead()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.lead_events (workspace_id, lead_id, event_type, metadata)
  values (
    new.workspace_id,
    new.id,
    'lead_created',
    jsonb_build_object('source', new.source, 'campaign_id', new.campaign_id, 'ad_id', new.ad_id)
  );
  insert into public.stage_history (user_id, workspace_id, lead_id, de, para)
  values (coalesce(auth.uid(), new.user_id), new.workspace_id, new.id, null, new.status);
  return new;
end;
$$;

drop trigger if exists depois_de_inserir_lead on public.leads;
create trigger depois_de_inserir_lead
  after insert on public.leads
  for each row execute function public.ao_inserir_lead();

create or replace function public.ao_registrar_evento_status_lead()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into public.lead_events (workspace_id, lead_id, event_type, metadata)
    values (
      new.workspace_id,
      new.id,
      case when new.status = 'closed' then 'won'
           when new.status = 'lost' then 'lost'
           else 'status_changed' end,
      jsonb_build_object('de', old.status, 'para', new.status, 'value', coalesce(new.value, 0))
    );
  end if;

  if new.qualified is distinct from old.qualified then
    insert into public.lead_events (workspace_id, lead_id, event_type, metadata)
    values (new.workspace_id, new.id, 'qualified', jsonb_build_object('qualified', new.qualified));
  end if;

  return new;
end;
$$;

drop trigger if exists depois_de_mudar_status_lead on public.leads;
create trigger depois_de_mudar_status_lead
  after update on public.leads
  for each row execute function public.ao_registrar_evento_status_lead();

-- ============================================================
-- 5. Conversas: entrega, eventos e validação de vínculos
-- ============================================================
alter table public.conversation_messages
  add column if not exists delivery_status text not null default 'sent'
    check (delivery_status in ('pending', 'sent', 'delivered', 'read', 'failed')),
  add column if not exists delivery_error text,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists conv_msgs_status_idx on public.conversation_messages (workspace_id, delivery_status);

create or replace function public.ao_inserir_mensagem_conversa()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_lead uuid; v_workspace uuid; v_contato timestamptz; v_confirmed boolean;
begin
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

drop trigger if exists depois_de_inserir_mensagem_conversa on public.conversation_messages;
create trigger depois_de_inserir_mensagem_conversa
  after insert or update of delivery_status on public.conversation_messages
  for each row execute function public.ao_inserir_mensagem_conversa();

create or replace function public.ao_atualizar_conversa()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.lead_id is not null and (tg_op = 'INSERT' or new.lead_id is distinct from old.lead_id
     or new.status is distinct from old.status or new.responsavel is distinct from old.responsavel) then
    if tg_op = 'UPDATE' and new.status is distinct from old.status and new.status = 'pendente' then
      insert into public.lead_events (workspace_id, lead_id, event_type, metadata)
      values (new.workspace_id, new.lead_id, 'handoff_requested', jsonb_build_object('conversation_id', new.id));
    end if;
    if tg_op = 'UPDATE' and new.responsavel is distinct from old.responsavel
       and new.responsavel not in ('ai', 'humano') then
      insert into public.lead_events (workspace_id, lead_id, event_type, metadata)
      values (new.workspace_id, new.lead_id, 'human_assigned', jsonb_build_object('conversation_id', new.id, 'assigned_to', new.responsavel));
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists depois_de_atualizar_conversa on public.conversations;
create trigger depois_de_atualizar_conversa
  after insert or update on public.conversations
  for each row execute function public.ao_atualizar_conversa();

-- ============================================================
-- 6. Agenda: responsável, ciclo de presença e conflito por especialista
-- ============================================================
alter table public.appointments
  add column if not exists assigned_to uuid references auth.users(id) on delete set null,
  add column if not exists notes text,
  add column if not exists meeting_url text,
  add column if not exists confirmed_at timestamptz,
  add column if not exists reminder_sent_at timestamptz,
  add column if not exists completed_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

alter table public.appointments drop constraint if exists appointments_status_check;
alter table public.appointments add constraint appointments_status_check
  check (status in ('agendado', 'confirmado', 'concluido', 'cancelado', 'no_show'));

drop index if exists public.appointments_ws_start_unique;
create index if not exists appointments_assigned_date_idx
  on public.appointments (workspace_id, assigned_to, start_at);

create or replace function public.validar_conflito_agendamento()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Apenas compromissos que ainda ocupam a agenda precisam validar conflito.
  -- Concluir, cancelar ou marcar no-show sempre deve ser permitido.
  if new.status not in ('agendado', 'confirmado') then return new; end if;

  if exists (
    select 1 from public.appointments a
    where a.workspace_id = new.workspace_id
      and a.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
      and a.status <> 'cancelado'
      and a.start_at < new.end_at
      and a.end_at > new.start_at
      and (
        a.assigned_to is null
        or new.assigned_to is null
        or a.assigned_to = new.assigned_to
      )
  ) then
    raise exception 'Já existe um compromisso nesse horário para este responsável.';
  end if;

  return new;
end;
$$;

drop trigger if exists antes_de_agendar on public.appointments;
create trigger antes_de_agendar
  before insert or update of start_at, end_at, status, assigned_to on public.appointments
  for each row execute function public.validar_conflito_agendamento();

create or replace function public.ao_alterar_agendamento()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_lead uuid; v_event text;
begin
  v_lead := coalesce(new.lead_id, old.lead_id);
  if v_lead is null then return new; end if;

  if tg_op = 'INSERT' then
    perform public.registrar_evento_lead(new.workspace_id, v_lead, 'appointment_scheduled',
      jsonb_build_object('appointment_id', new.id, 'start_at', new.start_at, 'assigned_to', new.assigned_to));
    return new;
  end if;

  if new.status is distinct from old.status then
    if new.status = 'confirmado' then
      new.confirmed_at := coalesce(new.confirmed_at, now());
      v_event := 'appointment_confirmed';
    elsif new.status = 'concluido' then
      new.completed_at := coalesce(new.completed_at, now());
      v_event := 'appointment_completed';
    elsif new.status = 'no_show' then
      v_event := 'appointment_no_show';
    elsif new.status = 'cancelado' then
      v_event := 'appointment_cancelled';
    end if;

    if v_event is not null then
      perform public.registrar_evento_lead(new.workspace_id, v_lead, v_event,
        jsonb_build_object('appointment_id', new.id, 'start_at', new.start_at));
    end if;
  end if;

  if new.start_at is distinct from old.start_at and new.status <> 'cancelado' then
    perform public.registrar_evento_lead(new.workspace_id, v_lead, 'appointment_rescheduled',
      jsonb_build_object('appointment_id', new.id, 'de', old.start_at, 'para', new.start_at));
  end if;

  return new;
end;
$$;

drop trigger if exists antes_de_alterar_agendamento on public.appointments;
create trigger antes_de_alterar_agendamento
  before insert or update on public.appointments
  for each row execute function public.ao_alterar_agendamento();

-- ============================================================
-- 7. Validação de vínculos entre registros do mesmo workspace
-- ============================================================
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

  if tg_table_name = 'appointments' and new.assigned_to is not null then
    if tg_op = 'INSERT' then
      v_validar_responsavel := true;
    elsif new.assigned_to is distinct from old.assigned_to then
      v_validar_responsavel := true;
    end if;

    if v_validar_responsavel and not exists (
      select 1 from public.workspace_members
      where workspace_id = new.workspace_id and user_id = new.assigned_to and active
    ) then
      raise exception 'Responsável não é membro ativo do workspace.';
    end if;
  end if;

  return new;
end;
$$;

-- Impede faixas de disponibilidade sobrepostas no mesmo dia/workspace.
create or replace function public.validar_conflito_disponibilidade()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from public.calendar_availability a
    where a.workspace_id = new.workspace_id
      and a.weekday = new.weekday
      and a.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
      and a.start_time < new.end_time
      and a.end_time > new.start_time
  ) then
    raise exception 'Já existe disponibilidade sobreposta neste dia.';
  end if;
  return new;
end;
$$;

drop trigger if exists antes_de_sobrepor_disponibilidade on public.calendar_availability;
create trigger antes_de_sobrepor_disponibilidade
  before insert or update of weekday, start_time, end_time on public.calendar_availability
  for each row execute function public.validar_conflito_disponibilidade();

do $$
declare t text;
begin
  foreach t in array array[
    'conversations','appointments','call_records','follow_ups',
    'conversation_messages','conversation_participants','conversation_assignments',
    'ai_agent_versions','ai_agent_knowledge','call_transcriptions','call_events','lead_tags'
  ]::text[] loop
    execute format('drop trigger if exists validar_workspace_%I on public.%I', t, t);
    execute format(
      'create trigger validar_workspace_%I before insert or update on public.%I for each row execute function public.validar_workspace_relacoes()',
      t, t
    );
  end loop;
end;
$$;

-- Histórico de estágio é append-only e gravado exclusivamente por trigger.
drop policy if exists "workspace leitura stage_history" on public.stage_history;
drop policy if exists "workspace escrita stage_history" on public.stage_history;
create policy "workspace leitura stage_history" on public.stage_history
  for select using (
    exists (
      select 1 from public.leads l
      where l.id = stage_history.lead_id
        and l.workspace_id = public.workspace_do_usuario()
        and (
          public.meu_papel() in ('owner', 'admin')
          or l.assigned_to = auth.uid()
          or l.assigned_to is null
        )
    )
  );

-- Dados de telefonia são escritos apenas pelo serviço de voz (service_role).
drop policy if exists "workspace escrita call_records" on public.call_records;
drop policy if exists "workspace escrita call_transcriptions" on public.call_transcriptions;
drop policy if exists "workspace escrita call_events" on public.call_events;

-- ============================================================
-- 8. RLS: uso, opt-out e logs não podem ser adulterados por vendedores
-- ============================================================
drop policy if exists "workspace leitura usage_records" on public.usage_records;
drop policy if exists "workspace escrita usage_records" on public.usage_records;
create policy "workspace leitura usage_records" on public.usage_records
  for select using (workspace_id = public.workspace_do_usuario());

drop policy if exists "workspace leitura opt_outs" on public.opt_outs;
drop policy if exists "workspace escrita opt_outs" on public.opt_outs;
create policy "workspace leitura opt_outs" on public.opt_outs
  for select using (workspace_id = public.workspace_do_usuario());
create policy "workspace gestao opt_outs" on public.opt_outs
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace());

-- Defaults de workspace em settings (apenas uma vez por workspace).
insert into public.workspace_settings (workspace_id)
select id from public.workspaces
on conflict (workspace_id) do nothing;

-- ============================================================
-- 9. Eliminação completa de dados pessoais vinculados ao lead
-- ============================================================
alter table public.conversations drop constraint if exists conversations_lead_id_fkey;
alter table public.conversations
  add constraint conversations_lead_id_fkey
  foreign key (lead_id) references public.leads(id) on delete cascade;

alter table public.call_records drop constraint if exists call_records_lead_id_fkey;
alter table public.call_records
  add constraint call_records_lead_id_fkey
  foreign key (lead_id) references public.leads(id) on delete cascade;

alter table public.appointments drop constraint if exists appointments_lead_id_fkey;
alter table public.appointments
  add constraint appointments_lead_id_fkey
  foreign key (lead_id) references public.leads(id) on delete cascade;

-- ============================================================
-- 10. Default de workspace para novos workspaces
-- ============================================================
create or replace function public.criar_workspace_inicial()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_workspace uuid;
begin
  insert into public.workspaces (owner_id, nome) values (new.id, 'Meu workspace') returning id into v_workspace;
  insert into public.workspace_members (workspace_id, user_id, role, email)
  values (v_workspace, new.id, 'owner', new.email) on conflict do nothing;
  insert into public.workspace_settings (workspace_id) values (v_workspace) on conflict do nothing;
  return new;
end;
$$;
