-- Telefonia SIP padrão por workspace, discador power-assistido e transferências.
-- O tronco é sempre PJSIP padrão; o provedor é apenas um template de campos.

create table if not exists public.workspace_telephony_configs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces(id) on delete cascade,
  provider_label text not null default 'Genérico (SIP padrão)',
  sip_host text not null,
  sip_port integer not null default 5060 check (sip_port between 1 and 65535),
  transport text not null default 'udp' check (transport in ('udp', 'tcp', 'tls')),
  sip_username text not null,
  auth_username text,
  password_ciphertext text not null,
  password_hint text,
  caller_id text,
  did_number text,
  endpoint_name text not null unique,
  codecs text[] not null default '{PCMU,PCMA,G722}',
  dtmf_mode text not null default 'rfc2833' check (dtmf_mode in ('rfc2833', 'inband', 'sipinfo', 'auto')),
  dial_strip_country boolean not null default false,
  dial_prefix text,
  concurrent_channels integer not null default 1 check (concurrent_channels between 1 and 20),
  active boolean not null default true,
  registration_status text not null default 'unknown' check (registration_status in ('unknown', 'syncing', 'registered', 'unregistered', 'error')),
  last_error text,
  last_checked_at timestamptz,
  last_test_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists telephony_config_ws_idx on public.workspace_telephony_configs (workspace_id);

create table if not exists public.transfer_targets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  tipo text not null check (tipo in ('callback', 'extensao', 'webrtc')),
  rotulo text not null,
  destino text not null,
  user_id uuid references auth.users(id) on delete set null,
  endpoint_name text,
  priority integer not null default 100,
  active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists transfer_targets_ws_idx on public.transfer_targets (workspace_id, tipo, priority);

create table if not exists public.call_campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  nome text not null,
  modo text not null default 'ia' check (modo in ('ia', 'discadora_humano')),
  agent_id uuid references public.ai_agents(id) on delete set null,
  telephony_config_id uuid references public.workspace_telephony_configs(id) on delete set null,
  caller_id text,
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'cancelled')),
  starts_at timestamptz,
  ends_at timestamptz,
  window_start time not null default '08:00',
  window_end time not null default '20:00',
  timezone text not null default 'America/Sao_Paulo',
  max_attempts integer not null default 3 check (max_attempts between 1 and 10),
  concurrency integer not null default 1 check (concurrency between 1 and 5),
  pause_seconds integer not null default 5 check (pause_seconds between 0 and 3600),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (window_end > window_start)
);
create index if not exists call_campaigns_ws_idx on public.call_campaigns (workspace_id, status, created_at desc);

create table if not exists public.call_campaign_leads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  campaign_id uuid not null references public.call_campaigns(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  phone text not null,
  status text not null default 'pending'
    check (status in ('pending', 'dialing', 'scheduled', 'completed', 'no_answer', 'busy', 'failed', 'voicemail', 'opt_out', 'invalid', 'cancelled', 'skipped')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  priority integer not null default 0,
  last_call_id uuid,
  last_result text,
  last_error text,
  claimed_at timestamptz,
  claimed_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, lead_id)
);
create index if not exists campaign_leads_due_idx
  on public.call_campaign_leads (workspace_id, status, next_attempt_at, priority desc, created_at);
create index if not exists campaign_leads_campaign_idx
  on public.call_campaign_leads (campaign_id, status);

alter table public.call_records
  add column if not exists campaign_id uuid references public.call_campaigns(id) on delete set null,
  add column if not exists campaign_lead_id uuid references public.call_campaign_leads(id) on delete set null,
  add column if not exists attempt_number integer,
  add column if not exists status text not null default 'completed'
    check (status in ('queued', 'dialing', 'ringing', 'answered', 'completed', 'no_answer', 'busy', 'failed', 'voicemail', 'transferred', 'cancelled')),
  add column if not exists hangup_cause text,
  add column if not exists trunk_config_id uuid references public.workspace_telephony_configs(id) on delete set null,
  add column if not exists caller_id text,
  add column if not exists dialed_number text,
  add column if not exists telecom_cost_usd numeric(12,6),
  add column if not exists ai_cost_usd numeric(12,6);

create index if not exists call_records_campaign_idx on public.call_records (campaign_id, created_at);
create index if not exists call_records_ws_status_idx on public.call_records (workspace_id, status, created_at desc);

update public.call_records
set status = case
  when coalesce(duracao_s, 0) > 0 then 'completed'
  else 'no_answer'
end
where status = 'completed' and duracao_s is null;

alter table public.workspace_telephony_configs enable row level security;
alter table public.transfer_targets enable row level security;
alter table public.call_campaigns enable row level security;
alter table public.call_campaign_leads enable row level security;

drop policy if exists "workspace leitura telephony_configs" on public.workspace_telephony_configs;
create policy "workspace leitura telephony_configs" on public.workspace_telephony_configs
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace gestao telephony_configs" on public.workspace_telephony_configs;
create policy "workspace gestao telephony_configs" on public.workspace_telephony_configs
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace());

drop policy if exists "workspace leitura transfer_targets" on public.transfer_targets;
create policy "workspace leitura transfer_targets" on public.transfer_targets
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace escrita transfer_targets" on public.transfer_targets;
create policy "workspace escrita transfer_targets" on public.transfer_targets
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

drop policy if exists "workspace leitura call_campaigns" on public.call_campaigns;
create policy "workspace leitura call_campaigns" on public.call_campaigns
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace escrita call_campaigns" on public.call_campaigns;
create policy "workspace escrita call_campaigns" on public.call_campaigns
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

drop policy if exists "workspace leitura call_campaign_leads" on public.call_campaign_leads;
create policy "workspace leitura call_campaign_leads" on public.call_campaign_leads
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace escrita call_campaign_leads" on public.call_campaign_leads;
create policy "workspace escrita call_campaign_leads" on public.call_campaign_leads
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

drop trigger if exists ao_inserir_telephony_configs_workspace on public.workspace_telephony_configs;
create trigger ao_inserir_telephony_configs_workspace before insert on public.workspace_telephony_configs
  for each row execute function public.definir_workspace_padrao();
drop trigger if exists ao_inserir_transfer_targets_workspace on public.transfer_targets;
create trigger ao_inserir_transfer_targets_workspace before insert on public.transfer_targets
  for each row execute function public.definir_workspace_padrao();
drop trigger if exists ao_inserir_call_campaigns_workspace on public.call_campaigns;
create trigger ao_inserir_call_campaigns_workspace before insert on public.call_campaigns
  for each row execute function public.definir_workspace_padrao();
drop trigger if exists ao_inserir_call_campaign_leads_workspace on public.call_campaign_leads;
create trigger ao_inserir_call_campaign_leads_workspace before insert on public.call_campaign_leads
  for each row execute function public.definir_workspace_padrao();

-- Claim atômico para o discador power-assistido: respeita janela da campanha.
create or replace function public.claim_next_call_job(p_worker text)
returns table (
  campaign_lead_id uuid,
  campaign_id uuid,
  workspace_id uuid,
  lead_id uuid,
  phone text,
  mode text,
  agent_id uuid,
  telephony_config_id uuid,
  caller_id text,
  attempt_number integer,
  max_attempts integer,
  concurrency integer
) language plpgsql security definer set search_path = public as $$
declare v_row record;
begin
  select cl.id as cl_id, c.id as c_id, c.workspace_id as ws_id, cl.lead_id as l_id,
         cl.phone as ph, c.modo as md, c.agent_id as ag_id, c.telephony_config_id as tc_id,
         c.caller_id as caller, (cl.attempts + 1) as attempt, c.max_attempts as max_att, c.concurrency as conc
  into v_row
  from public.call_campaign_leads cl
  join public.call_campaigns c on c.id = cl.campaign_id
  where cl.status in ('pending', 'scheduled')
    and cl.next_attempt_at <= now()
    and cl.attempts < c.max_attempts
    and c.status = 'active'
    and (c.starts_at is null or c.starts_at <= now())
    and (c.ends_at is null or c.ends_at >= now())
    and (cl.next_attempt_at at time zone c.timezone)::time >= c.window_start
    and (cl.next_attempt_at at time zone c.timezone)::time < c.window_end
    and (now() at time zone c.timezone)::time >= c.window_start
    and (now() at time zone c.timezone)::time < c.window_end
  order by cl.priority desc, cl.next_attempt_at asc, cl.created_at asc
  for update of cl skip locked
  limit 1;

  if v_row.cl_id is null then return; end if;

  update public.call_campaign_leads
  set status = 'dialing', attempts = attempts + 1,
      claimed_at = now(), claimed_by = p_worker, updated_at = now()
  where id = v_row.cl_id;

  campaign_lead_id := v_row.cl_id;
  campaign_id := v_row.c_id;
  workspace_id := v_row.ws_id;
  lead_id := v_row.l_id;
  phone := v_row.ph;
  mode := v_row.md;
  agent_id := v_row.ag_id;
  telephony_config_id := v_row.tc_id;
  caller_id := v_row.caller;
  attempt_number := v_row.attempt;
  max_attempts := v_row.max_att;
  concurrency := v_row.conc;
  return next;
end;
$$;

revoke all on function public.claim_next_call_job(text) from public, anon, authenticated;
grant execute on function public.claim_next_call_job(text) to service_role;
