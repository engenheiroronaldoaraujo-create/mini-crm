-- F2 — Fundação Uana: endurece RLS (remove políticas legadas por user_id,
-- escopo por responsável para vendedor) + cria tabelas de conversação, agentes,
-- telefonia, automação, uso, opt-out e auditoria. Roda com backup ativo.

-- 0. Papel do usuário no workspace atual
create or replace function public.meu_papel()
returns text language sql stable security definer set search_path = public as $$
  select role from public.workspace_members
  where user_id = auth.uid() and active
  order by (role = 'owner') asc, created_at desc
  limit 1
$$;

-- 1. Remove políticas legadas por user_id (somavam acesso fora do workspace)
drop policy if exists "Users can view their own leads" on public.leads;
drop policy if exists "Users can insert their own leads" on public.leads;
drop policy if exists "Users can update their own leads" on public.leads;
drop policy if exists "Users can delete their own leads" on public.leads;
drop policy if exists "Users can view interactions of their leads" on public.interactions;
drop policy if exists "Users can insert interactions for their leads" on public.interactions;
drop policy if exists "Users can update interactions of their leads" on public.interactions;
drop policy if exists "Users can delete interactions of their leads" on public.interactions;

-- 2. Leitura de leads com escopo por responsável (owner/admin veem tudo)
drop policy if exists "workspace leitura leads" on public.leads;
create policy "workspace leitura leads" on public.leads
  for select using (
    workspace_id = public.workspace_do_usuario()
    and (
      public.meu_papel() in ('owner', 'admin')
      or assigned_to = auth.uid()
      or assigned_to is null
    )
  );

-- 3. Escrita de leads: insert livre p/ quem escreve; update restrito; delete só gestão
drop policy if exists "workspace escrita leads" on public.leads;
create policy "workspace escrita leads" on public.leads
  for insert with check (
    workspace_id = public.workspace_do_usuario()
    and public.pode_escrever_no_workspace()
  );

create policy "workspace atualiza leads" on public.leads
  for update using (
    workspace_id = public.workspace_do_usuario()
    and public.pode_escrever_no_workspace()
    and (
      public.meu_papel() in ('owner', 'admin')
      or assigned_to = auth.uid()
      or assigned_to is null
    )
  )
  with check (
    workspace_id = public.workspace_do_usuario()
    and public.pode_escrever_no_workspace()
  );

create policy "workspace apaga leads" on public.leads
  for delete using (
    workspace_id = public.workspace_do_usuario()
    and public.meu_papel() in ('owner', 'admin')
  );

-- 4. Interações herdam o mesmo escopo do lead
drop policy if exists "workspace leitura interacoes" on public.interactions;
create policy "workspace leitura interacoes" on public.interactions
  for select using (
    exists (
      select 1 from public.leads l
      where l.id = interactions.lead_id
        and l.workspace_id = public.workspace_do_usuario()
        and (
          public.meu_papel() in ('owner', 'admin')
          or l.assigned_to = auth.uid()
          or l.assigned_to is null
        )
    )
  );

drop policy if exists "workspace escrita interacoes" on public.interactions;
create policy "workspace escrita interacoes" on public.interactions
  for insert with check (
    public.pode_escrever_no_workspace()
    and exists (
      select 1 from public.leads l
      where l.id = interactions.lead_id
        and l.workspace_id = public.workspace_do_usuario()
        and (
          public.meu_papel() in ('owner', 'admin')
          or l.assigned_to = auth.uid()
          or l.assigned_to is null
        )
    )
  );

create policy "workspace atualiza interacoes" on public.interactions
  for update using (
    public.pode_escrever_no_workspace()
    and exists (
      select 1 from public.leads l
      where l.id = interactions.lead_id
        and l.workspace_id = public.workspace_do_usuario()
        and (
          public.meu_papel() in ('owner', 'admin')
          or l.assigned_to = auth.uid()
          or l.assigned_to is null
        )
    )
  )
  with check (
    public.pode_escrever_no_workspace()
    and exists (
      select 1 from public.leads l
      where l.id = interactions.lead_id
        and l.workspace_id = public.workspace_do_usuario()
    )
  );

create policy "workspace apaga interacoes" on public.interactions
  for delete using (
    public.meu_papel() in ('owner', 'admin')
    and exists (
      select 1 from public.leads l
      where l.id = interactions.lead_id
        and l.workspace_id = public.workspace_do_usuario()
    )
  );

-- 5. Tabelas da Uana
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  canal text not null check (canal in ('whatsapp', 'telefone', 'manual')),
  contato text not null,
  instancia text,
  status text not null default 'aberta' check (status in ('aberta', 'pendente', 'encerrada')),
  responsavel text not null default 'ai' check (responsavel = 'ai' or responsavel ~ '^[0-9a-f-]{36}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, canal, contato, instancia)
);
create index if not exists conversations_ws_idx on public.conversations (workspace_id, status);
create index if not exists conversations_lead_idx on public.conversations (lead_id);

create table if not exists public.conversation_participants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  tipo text not null check (tipo in ('lead', 'agente_ia', 'humano')),
  referencia text,
  created_at timestamptz not null default now()
);
create index if not exists conv_parts_conv_idx on public.conversation_participants (conversation_id);

create table if not exists public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  message_id text not null,
  direcao text not null check (direcao in ('entrada', 'saida')),
  tipo text not null default 'texto' check (tipo in ('texto', 'audio', 'imagem', 'arquivo', 'sistema')),
  conteudo text,
  midia_url text,
  transcricao text,
  tokens_in integer default 0,
  tokens_out integer default 0,
  custo_usd numeric(12,6) default 0,
  created_at timestamptz not null default now(),
  unique (workspace_id, message_id)
);
create index if not exists conv_msgs_conv_idx on public.conversation_messages (conversation_id, created_at);

create table if not exists public.ai_agents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  nome text not null,
  tipo text not null check (tipo in ('sdr_whatsapp', 'voz', 'closer', 'supervisor')),
  modelo text not null,
  temperatura numeric(3,2) default 0.7,
  system_prompt text not null,
  canais text[] not null default '{whatsapp}',
  horario_inicio time,
  horario_fim time,
  limite_min_mes integer,
  transfer_rules jsonb not null default '{}',
  ativo boolean not null default false,
  versao_ativa integer not null default 1,
  created_at timestamptz not null default now()
);
create index if not exists ai_agents_ws_idx on public.ai_agents (workspace_id);

create table if not exists public.ai_agent_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  agent_id uuid not null references public.ai_agents(id) on delete cascade,
  versao integer not null,
  system_prompt text not null,
  parametros jsonb not null default '{}',
  motivo text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (agent_id, versao)
);

create table if not exists public.ai_agent_knowledge (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  agent_id uuid not null references public.ai_agents(id) on delete cascade,
  titulo text not null,
  conteudo text not null,
  origem text,
  created_at timestamptz not null default now()
);
create index if not exists ai_knowledge_agent_idx on public.ai_agent_knowledge (agent_id);

create table if not exists public.call_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  agent_id uuid references public.ai_agents(id) on delete set null,
  direcao text not null default 'ativa' check (direcao in ('ativa', 'receptiva')),
  telefone text not null,
  duracao_s integer,
  gravacao_url text,
  resultado text,
  custo_usd numeric(12,6) default 0,
  created_at timestamptz not null default now()
);
create index if not exists call_records_ws_idx on public.call_records (workspace_id, created_at);
create index if not exists call_records_lead_idx on public.call_records (lead_id);

create table if not exists public.call_transcriptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  call_id uuid not null references public.call_records(id) on delete cascade,
  quem text not null check (quem in ('cliente', 'agente', 'sistema')),
  texto text not null,
  inicio_ms integer,
  fim_ms integer,
  confianca numeric(4,3),
  created_at timestamptz not null default now()
);
create index if not exists call_transc_call_idx on public.call_transcriptions (call_id);

create table if not exists public.call_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  call_id uuid not null references public.call_records(id) on delete cascade,
  evento text not null,
  detalhe jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists call_events_call_idx on public.call_events (call_id);

create table if not exists public.automation_executions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  workflow text not null,
  chave_idempotencia text not null,
  status text not null default 'ok' check (status in ('ok', 'erro', 'pulou')),
  tentativas integer not null default 1,
  erro text,
  created_at timestamptz not null default now(),
  unique (workspace_id, chave_idempotencia)
);
create index if not exists autom_exec_ws_idx on public.automation_executions (workspace_id, created_at);

create table if not exists public.conversation_assignments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  de text not null,
  para text not null,
  motivo text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists conv_assign_conv_idx on public.conversation_assignments (conversation_id);

create table if not exists public.usage_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provedor text not null,
  recurso text not null,
  quantidade numeric(14,4) not null,
  unidade text not null,
  custo_usd numeric(12,6) not null default 0,
  referencia_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists usage_ws_idx on public.usage_records (workspace_id, created_at);

create table if not exists public.opt_outs (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  canal text not null,
  contato text not null,
  motivo text,
  created_at timestamptz not null default now(),
  primary key (workspace_id, canal, contato)
);

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  ator uuid references auth.users(id),
  acao text not null,
  entidade text not null,
  entidade_id text,
  detalhe jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists audit_ws_idx on public.audit_log (workspace_id, created_at);

-- 6. RLS das tabelas novas (workspace; escrita exige papel editor)
do $$
declare t text;
begin
  for t in select unnest(array[
    'conversations','conversation_participants','conversation_messages',
    'ai_agents','ai_agent_versions','ai_agent_knowledge',
    'call_records','call_transcriptions','call_events',
    'automation_executions','conversation_assignments','usage_records',
    'opt_outs'
  ]) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "workspace leitura %I" on public.%I', t, t);
    execute format(
      'create policy "workspace leitura %I" on public.%I for select using (workspace_id = public.workspace_do_usuario())',
      t, t);
    execute format('drop policy if exists "workspace escrita %I" on public.%I', t, t);
    execute format(
      'create policy "workspace escrita %I" on public.%I for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace()) with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())',
      t, t);
  end loop;
end $$;

-- audit_log: append-only (insert + select, sem update/delete)
alter table public.audit_log enable row level security;
drop policy if exists "workspace leitura audit_log" on public.audit_log;
create policy "workspace leitura audit_log" on public.audit_log
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace escrita audit_log" on public.audit_log;
create policy "workspace escrita audit_log" on public.audit_log
  for insert with check (
    workspace_id = public.workspace_do_usuario()
    and public.pode_escrever_no_workspace()
  );

-- 7. Defaults de workspace nas tabelas novas
do $$
declare t text;
begin
  for t in select unnest(array[
    'conversations','conversation_participants','conversation_messages',
    'ai_agents','ai_agent_versions','ai_agent_knowledge',
    'call_records','call_transcriptions','call_events',
    'automation_executions','conversation_assignments','usage_records',
    'opt_outs','audit_log'
  ]) loop
    execute format('drop trigger if exists ao_inserir_%I_workspace on public.%I', t, t);
    execute format('create trigger ao_inserir_%I_workspace before insert on public.%I for each row execute function public.definir_workspace_padrao()', t, t);
  end loop;
end $$;
