-- Planos Fluana: catálogo, assinatura por workspace, overrides, franquia de
-- conversas de IA, onboarding e bloqueios de limite no banco (servidor).

create table if not exists public.plan_catalog (
  slug text primary key,
  nome text not null,
  monthly_price_brl numeric(10,2) not null check (monthly_price_brl >= 0),
  implantation_amount_brl numeric(10,2) not null default 0 check (implantation_amount_brl >= 0),
  users_limit integer not null default 3,
  workspaces_limit integer not null default 1,
  funnels_limit integer not null default 1,
  whatsapp_numbers_limit integer not null default 1,
  active_agents_limit integer not null default 1,
  ai_conversations_month integer not null default 500,
  supports_voice boolean not null default false,
  supports_dialer boolean not null default false,
  supports_transfer boolean not null default false,
  supports_roi boolean not null default false,
  supports_full_audit boolean not null default false,
  recording_retention_days integer not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.plan_catalog (
  slug, nome, monthly_price_brl, implantation_amount_brl,
  users_limit, workspaces_limit, funnels_limit, whatsapp_numbers_limit,
  active_agents_limit, ai_conversations_month,
  supports_voice, supports_dialer, supports_transfer, supports_roi,
  supports_full_audit, recording_retention_days
) values
  ('essencial', 'Essencial', 297, 0, 3, 1, 1, 1, 1, 500, false, false, false, false, false, 0),
  ('profissional', 'Profissional', 597, 1194, 8, 1, 3, 2, 2, 1500, true, true, true, true, false, 180),
  ('performance', 'Performance', 997, 1994, 15, 3, -1, 3, 4, 4000, true, true, true, true, true, 365)
on conflict (slug) do nothing;

create table if not exists public.workspace_subscriptions (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  plan_slug text not null default 'essencial' references public.plan_catalog(slug),
  cycle text not null default 'monthly' check (cycle in ('monthly', 'annual')),
  annual_benefit text not null default 'none' check (annual_benefit in ('none', 'A', 'B')),
  status text not null default 'trial' check (status in ('trial', 'piloto', 'ativa', 'inadimplente', 'cancelada', 'suspensa')),
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz not null default (now() + interval '1 month'),
  loyalty_until date,
  extras jsonb not null default '{}'::jsonb,
  implantation_amount_brl numeric(10,2) not null default 0,
  implantation_status text not null default 'pendente' check (implantation_status in ('pendente', 'paga', 'isenta', 'nao_aplicavel')),
  implantation_waived_reason text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists subscriptions_status_idx on public.workspace_subscriptions (status, current_period_end);

-- Empresas já existentes começam em Profissional/piloto para não perder módulos atuais.
insert into public.workspace_subscriptions (workspace_id, plan_slug, status, implantation_amount_brl, implantation_status)
select w.id, 'profissional', 'piloto', 1194, 'pendente'
from public.workspaces w
on conflict (workspace_id) do nothing;

create table if not exists public.workspace_limit_overrides (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  metric text not null,
  limit_value integer not null,
  reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, metric)
);
create index if not exists limit_overrides_ws_idx on public.workspace_limit_overrides (workspace_id);

create table if not exists public.ai_conversation_usage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  contact text not null,
  window_start timestamptz not null,
  window_end timestamptz not null,
  counted_at timestamptz not null default now()
);
create index if not exists ai_usage_ws_idx on public.ai_conversation_usage (workspace_id, counted_at);
create index if not exists ai_usage_conv_idx on public.ai_conversation_usage (conversation_id, window_start desc);

create table if not exists public.onboarding_progress (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  assisted boolean not null default false,
  responsible_user_id uuid references auth.users(id) on delete set null,
  company_segment text,
  steps jsonb not null default '{}'::jsonb,
  status text not null default 'em_andamento' check (status in ('em_andamento', 'concluido')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.plan_catalog enable row level security;
alter table public.workspace_subscriptions enable row level security;
alter table public.workspace_limit_overrides enable row level security;
alter table public.ai_conversation_usage enable row level security;
alter table public.onboarding_progress enable row level security;

drop policy if exists "leitura catalogo planos" on public.plan_catalog;
create policy "leitura catalogo planos" on public.plan_catalog
  for select using (active = true);

drop policy if exists "leitura assinatura workspace" on public.workspace_subscriptions;
create policy "leitura assinatura workspace" on public.workspace_subscriptions
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "gestao assinatura workspace" on public.workspace_subscriptions;
create policy "gestao assinatura workspace" on public.workspace_subscriptions
  for update using (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_gerenciar_workspace());

drop policy if exists "leitura overrides workspace" on public.workspace_limit_overrides;
create policy "leitura overrides workspace" on public.workspace_limit_overrides
  for select using (workspace_id = public.workspace_do_usuario());

drop policy if exists "leitura uso ia workspace" on public.ai_conversation_usage;
create policy "leitura uso ia workspace" on public.ai_conversation_usage
  for select using (workspace_id = public.workspace_do_usuario());

drop policy if exists "leitura onboarding workspace" on public.onboarding_progress;
create policy "leitura onboarding workspace" on public.onboarding_progress
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "escrita onboarding workspace" on public.onboarding_progress;
create policy "escrita onboarding workspace" on public.onboarding_progress
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

drop trigger if exists ao_inserir_subscriptions_workspace on public.workspace_subscriptions;
create trigger ao_inserir_subscriptions_workspace before insert on public.workspace_subscriptions
  for each row execute function public.definir_workspace_padrao();
drop trigger if exists ao_inserir_onboarding_workspace on public.onboarding_progress;
create trigger ao_inserir_onboarding_workspace before insert on public.onboarding_progress
  for each row execute function public.definir_workspace_padrao();

-- ============================================================
-- Resolução de limites (plano + extras + overrides)
-- ============================================================
create or replace function public.limite_efetivo(p_workspace uuid, p_metric text)
returns integer language plpgsql stable security definer set search_path = public as $$
declare
  v_override integer;
  v_plan public.plan_catalog%rowtype;
  v_extras jsonb;
  v_base integer;
begin
  select limit_value into v_override
  from public.workspace_limit_overrides
  where workspace_id = p_workspace and metric = p_metric;
  if v_override is not null then return v_override; end if;

  select p.* into v_plan
  from public.workspace_subscriptions s
  join public.plan_catalog p on p.slug = s.plan_slug
  where s.workspace_id = p_workspace;
  if v_plan.slug is null then return null; end if;

  select coalesce(extras, '{}'::jsonb) into v_extras
  from public.workspace_subscriptions where workspace_id = p_workspace;

  v_base := case p_metric
    when 'users' then v_plan.users_limit
    when 'workspaces' then v_plan.workspaces_limit
    when 'funnels' then v_plan.funnels_limit
    when 'whatsapp_numbers' then v_plan.whatsapp_numbers_limit
    when 'active_agents' then v_plan.active_agents_limit
    when 'ai_conversations' then v_plan.ai_conversations_month
      + coalesce((v_extras->>'pacote_conversas')::integer, 0) * 500
    else null
  end;
  return v_base;
end;
$$;

create or replace function public.bloquear_se_acima_do_limite(
  p_workspace uuid,
  p_metric text,
  p_atual integer,
  p_rotulo text
) returns void language plpgsql security definer set search_path = public as $$
declare v_limite integer;
begin
  v_limite := public.limite_efetivo(p_workspace, p_metric);
  if v_limite is null or v_limite < 0 then return; end if;
  if p_atual >= v_limite then
    raise exception 'Limite do plano atingido: % (máx. %). Contrate um extra ou faça upgrade em Configurações → Plano.', p_rotulo, v_limite;
  end if;
end;
$$;

-- Usuários: convites pendentes + membros contam para o limite.
create or replace function public.validar_limite_usuarios()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_total integer;
begin
  if tg_op = 'INSERT' and tg_table_name = 'workspace_invites' then
    select
      (select count(*) from public.workspace_members where workspace_id = new.workspace_id and active)
      + (select count(*) from public.workspace_invites where workspace_id = new.workspace_id and accepted_at is null)
    into v_total;
    perform public.bloquear_se_acima_do_limite(new.workspace_id, 'users', v_total, 'usuários');
  elsif tg_op = 'INSERT' and tg_table_name = 'workspace_members' then
    select count(*) into v_total
    from public.workspace_members
    where workspace_id = new.workspace_id and active;
    perform public.bloquear_se_acima_do_limite(new.workspace_id, 'users', v_total, 'usuários');
  end if;
  return new;
end;
$$;

drop trigger if exists validar_limite_convites on public.workspace_invites;
create trigger validar_limite_convites
  before insert on public.workspace_invites
  for each row execute function public.validar_limite_usuarios();
drop trigger if exists validar_limite_membros on public.workspace_members;
create trigger validar_limite_membros
  before insert on public.workspace_members
  for each row execute function public.validar_limite_usuarios();

-- Funis por workspace.
create or replace function public.validar_limite_funis()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_total integer;
begin
  select count(*) into v_total from public.pipelines where workspace_id = new.workspace_id;
  perform public.bloquear_se_acima_do_limite(new.workspace_id, 'funnels', v_total, 'funis');
  return new;
end;
$$;
drop trigger if exists validar_limite_funis_trigger on public.pipelines;
create trigger validar_limite_funis_trigger
  before insert on public.pipelines
  for each row execute function public.validar_limite_funis();

-- Números de WhatsApp ativos por workspace.
create or replace function public.validar_limite_whatsapp()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_total integer;
begin
  if new.ativo then
    select count(*) into v_total
    from public.whatsapp_instances
    where workspace_id = new.workspace_id and ativo and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);
    perform public.bloquear_se_acima_do_limite(new.workspace_id, 'whatsapp_numbers', v_total, 'números de WhatsApp');
  end if;
  return new;
end;
$$;
drop trigger if exists validar_limite_whatsapp_trigger on public.whatsapp_instances;
create trigger validar_limite_whatsapp_trigger
  before insert or update of ativo, workspace_id on public.whatsapp_instances
  for each row execute function public.validar_limite_whatsapp();

-- Agentes ativos por workspace.
create or replace function public.validar_limite_agentes()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_total integer;
begin
  if new.ativo then
    select count(*) into v_total
    from public.ai_agents
    where workspace_id = new.workspace_id and ativo and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);
    perform public.bloquear_se_acima_do_limite(new.workspace_id, 'active_agents', v_total, 'agentes ativos');
  end if;
  return new;
end;
$$;
drop trigger if exists validar_limite_agentes_trigger on public.ai_agents;
create trigger validar_limite_agentes_trigger
  before insert or update of ativo, workspace_id on public.ai_agents
  for each row execute function public.validar_limite_agentes();
