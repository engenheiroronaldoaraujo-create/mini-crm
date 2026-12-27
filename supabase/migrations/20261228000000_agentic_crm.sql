-- Arquitetura agêntica (V1) — Camada de contexto, governança e auditoria.
-- Migração aditiva: apenas cria colunas/tabelas/índices/políticas, sem remover
-- dados ou estruturas existentes. Dual-write mantém ai_summary/ai_data em
-- paralelo a last_ai_summary/qualification_data.

-- ============================================================
-- 1. Contexto vivo no lead
-- ============================================================
alter table public.leads
  add column if not exists ai_mode text not null default 'active',
  add column if not exists qualification_data jsonb not null default '{}'::jsonb,
  add column if not exists last_ai_summary text,
  add column if not exists last_contact_channel text;

alter table public.leads drop constraint if exists leads_ai_mode_check;
alter table public.leads add constraint leads_ai_mode_check
  check (ai_mode in ('active', 'paused', 'human_only'));

alter table public.leads drop constraint if exists leads_last_contact_channel_check;
alter table public.leads add constraint leads_last_contact_channel_check
  check (last_contact_channel is null
    or last_contact_channel in ('whatsapp_text', 'whatsapp_audio', 'voice_call'));

create index if not exists leads_ws_ai_mode_idx on public.leads (workspace_id, ai_mode);

-- Backfill a partir dos campos legados, sem apagar os existentes.
update public.leads
set last_ai_summary = ai_summary
where last_ai_summary is null
  and ai_summary is not null
  and btrim(ai_summary) <> '';

update public.leads
set qualification_data = ai_data
where (qualification_data is null or qualification_data = '{}'::jsonb)
  and ai_data is not null
  and ai_data <> '{}'::jsonb;

-- ============================================================
-- 2. Auditoria dedicada das decisões da IA (append-only)
-- ============================================================
create table if not exists public.agent_audit_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  actor_type text not null default 'system'
    check (actor_type in ('ai', 'human', 'system')),
  action text not null,
  reason text,
  payload jsonb not null default '{}'::jsonb,
  confidence_score numeric(5,4)
    check (confidence_score is null or (confidence_score >= 0 and confidence_score <= 1)),
  created_at timestamptz not null default now()
);

create index if not exists agent_audit_logs_ws_lead_idx
  on public.agent_audit_logs (workspace_id, lead_id, created_at desc);
create index if not exists agent_audit_logs_ws_action_idx
  on public.agent_audit_logs (workspace_id, action, created_at desc);

alter table public.agent_audit_logs enable row level security;

drop policy if exists "workspace leitura agent_audit_logs" on public.agent_audit_logs;
create policy "workspace leitura agent_audit_logs" on public.agent_audit_logs
  for select using (workspace_id = public.workspace_do_usuario());

-- Escrita apenas por service_role (webhook/orquestrador) e cenários
-- autenticados do próprio workspace com permissão de edição.
drop policy if exists "workspace escrita agent_audit_logs" on public.agent_audit_logs;
create policy "workspace escrita agent_audit_logs" on public.agent_audit_logs
  for insert with check (
    workspace_id = public.workspace_do_usuario()
    and public.pode_escrever_no_workspace()
  );
-- Sem policies de UPDATE/DELETE: trilha imutável.

drop trigger if exists ao_inserir_agent_audit_logs_workspace on public.agent_audit_logs;
create trigger ao_inserir_agent_audit_logs_workspace
  before insert on public.agent_audit_logs
  for each row execute function public.definir_workspace_padrao();

-- ============================================================
-- 3. Configuração do agente por empresa (onboarding sem prompt)
-- ============================================================
create table if not exists public.agent_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  agent_name text,
  offer_description text,
  price_rules text,
  available_hours jsonb not null default '{}'::jsonb,
  qualification_questions jsonb not null default '[]'::jsonb,
  objection_handlers jsonb not null default '[]'::jsonb,
  forbidden_promises text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.agent_settings enable row level security;

drop policy if exists "workspace leitura agent_settings" on public.agent_settings;
create policy "workspace leitura agent_settings" on public.agent_settings
  for select using (workspace_id = public.workspace_do_usuario());

drop policy if exists "workspace gestao agent_settings" on public.agent_settings;
create policy "workspace gestao agent_settings" on public.agent_settings
  for all using (
    workspace_id = public.workspace_do_usuario()
    and public.pode_gerenciar_workspace()
  )
  with check (
    workspace_id = public.workspace_do_usuario()
    and public.pode_gerenciar_workspace()
  );

-- Seed: garante linha de configuração para workspaces já existentes.
insert into public.agent_settings (workspace_id)
select id from public.workspaces
on conflict (workspace_id) do nothing;

-- ============================================================
-- 4. Notificações internas (ex.: handoff para humano)
-- ============================================================
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  type text not null default 'handoff',
  title text not null,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_ws_user_idx
  on public.notifications (workspace_id, user_id, read_at, created_at desc);
create index if not exists notifications_ws_lead_idx
  on public.notifications (workspace_id, lead_id);

alter table public.notifications enable row level security;

drop policy if exists "workspace leitura notifications" on public.notifications;
create policy "workspace leitura notifications" on public.notifications
  for select using (
    workspace_id = public.workspace_do_usuario()
    and (user_id is null or user_id = auth.uid())
  );

drop policy if exists "workspace atualiza notifications" on public.notifications;
create policy "workspace atualiza notifications" on public.notifications
  for update using (
    workspace_id = public.workspace_do_usuario()
    and (user_id is null or user_id = auth.uid())
  )
  with check (
    workspace_id = public.workspace_do_usuario()
    and (user_id is null or user_id = auth.uid())
  );

drop policy if exists "workspace escrita notifications" on public.notifications;
create policy "workspace escrita notifications" on public.notifications
  for insert with check (
    workspace_id = public.workspace_do_usuario()
    and public.pode_escrever_no_workspace()
  );

drop trigger if exists ao_inserir_notifications_workspace on public.notifications;
create trigger ao_inserir_notifications_workspace
  before insert on public.notifications
  for each row execute function public.definir_workspace_padrao();

-- ============================================================
-- 5. Idempotência de eventos do agente (webhook / serviço de voz)
-- ============================================================
create table if not exists public.agent_event_dedup (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  event_key text not null,
  event_type text not null,
  lead_id uuid references public.leads(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, event_key)
);

alter table public.agent_event_dedup enable row level security;

drop policy if exists "workspace leitura agent_event_dedup" on public.agent_event_dedup;
create policy "workspace leitura agent_event_dedup" on public.agent_event_dedup
  for select using (workspace_id = public.workspace_do_usuario());

drop trigger if exists ao_inserir_agent_event_dedup_workspace on public.agent_event_dedup;
create trigger ao_inserir_agent_event_dedup_workspace
  before insert on public.agent_event_dedup
  for each row execute function public.definir_workspace_padrao();
