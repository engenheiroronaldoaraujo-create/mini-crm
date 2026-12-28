-- Bloco 5 — Console conversacional do operador (copiloto interno).
-- Migração aditiva: histórico do chat por workspace/usuário e fila de ações
-- de alto impacto aguardando confirmação explícita.

create table if not exists public.agent_operator_messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists agent_operator_messages_ws_user_idx
  on public.agent_operator_messages (workspace_id, user_id, created_at);

alter table public.agent_operator_messages enable row level security;

drop policy if exists "workspace leitura agent_operator_messages" on public.agent_operator_messages;
create policy "workspace leitura agent_operator_messages" on public.agent_operator_messages
  for select using (
    workspace_id = public.workspace_do_usuario()
    and user_id = auth.uid()
  );

drop policy if exists "workspace escrita agent_operator_messages" on public.agent_operator_messages;
create policy "workspace escrita agent_operator_messages" on public.agent_operator_messages
  for insert with check (
    workspace_id = public.workspace_do_usuario()
    and user_id = auth.uid()
    and public.pode_escrever_no_workspace()
  );

drop trigger if exists ao_inserir_agent_operator_messages_workspace on public.agent_operator_messages;
create trigger ao_inserir_agent_operator_messages_workspace
  before insert on public.agent_operator_messages
  for each row execute function public.definir_workspace_padrao();

create table if not exists public.agent_operator_pending_actions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  tool_name text not null,
  arguments jsonb not null default '{}'::jsonb,
  summary text,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'cancelled', 'expired')),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists agent_operator_pending_ws_user_idx
  on public.agent_operator_pending_actions (workspace_id, user_id, status, created_at);

alter table public.agent_operator_pending_actions enable row level security;

drop policy if exists "workspace leitura agent_operator_pending_actions" on public.agent_operator_pending_actions;
create policy "workspace leitura agent_operator_pending_actions" on public.agent_operator_pending_actions
  for select using (
    workspace_id = public.workspace_do_usuario()
    and user_id = auth.uid()
  );

drop policy if exists "workspace escrita agent_operator_pending_actions" on public.agent_operator_pending_actions;
create policy "workspace escrita agent_operator_pending_actions" on public.agent_operator_pending_actions
  for insert with check (
    workspace_id = public.workspace_do_usuario()
    and user_id = auth.uid()
    and public.pode_escrever_no_workspace()
  );

drop policy if exists "workspace atualiza agent_operator_pending_actions" on public.agent_operator_pending_actions;
create policy "workspace atualiza agent_operator_pending_actions" on public.agent_operator_pending_actions
  for update using (
    workspace_id = public.workspace_do_usuario()
    and user_id = auth.uid()
  ) with check (
    workspace_id = public.workspace_do_usuario()
    and user_id = auth.uid()
  );

drop trigger if exists ao_inserir_agent_operator_pending_actions_workspace on public.agent_operator_pending_actions;
create trigger ao_inserir_agent_operator_pending_actions_workspace
  before insert on public.agent_operator_pending_actions
  for each row execute function public.definir_workspace_padrao();
