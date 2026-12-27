-- CRM - TODAS AS MIGRATIONS EM ORDEM (arquivo gerado)
-- Gerado automaticamente a partir de supabase/migrations/*.sql pela ordem
-- dos nomes. NÃO editar à mão: mudança nova entra como arquivo novo numerado
-- em migrations-manual/ (SQL Editor) E em migrations/ (CLI Supabase).
-- Rode este arquivo inteiro no SQL Editor do Supabase.
-- FACA BACKUP ANTES (a 006 mexe em RLS).


-- ===== 20261203000000_base_completa.sql =====

-- CRM - TODAS AS MIGRATIONS EM ORDEM
-- Rode este arquivo inteiro no SQL Editor do Supabase.
-- FACA BACKUP ANTES (a 006 mexe em RLS).

-- ============================================================
-- 001-cidade-segmento.sql
-- ============================================================
-- M1/M2 — colunas de localização e segmento para busca/filtro no funil.
-- Roda no SQL Editor do Supabase antes de importar novos CSVs.
-- A tabela leads já tem RLS; novas colunas herdam as políticas existentes.

alter table public.leads
  add column if not exists cidade text,
  add column if not exists segmento text;

-- Preenche quem já foi importado a partir da observação gerada pela importação.
update public.leads
set segmento = substring(observacao from 'Segmento: ([^' || chr(10) || ']+)')
where segmento is null and observacao like '%Segmento: %';

update public.leads
set cidade = substring(observacao from 'Local: ([^' || chr(10) || ']+)')
where cidade is null and observacao like '%Local: %';

create index if not exists leads_cidade_idx on public.leads (cidade);
create index if not exists leads_segmento_idx on public.leads (segmento);

-- ============================================================
-- 002-site.sql
-- ============================================================
-- M3/M4 — site do lead, usado no card/detalhe e na importação.
-- Roda no SQL Editor do Supabase antes de importar novos CSVs.

alter table public.leads
  add column if not exists site text;

-- Preenche quem já foi importado a partir da observação gerada pela importação.
update public.leads
set site = substring(observacao from 'Site: ([^' || chr(10) || ']+)')
where site is null and observacao like '%Site: %';

-- ============================================================
-- 003-etiquetas.sql
-- ============================================================
-- F5 — Etiquetas por usuário e vínculo com leads.
-- Roda no SQL Editor do Supabase antes de usar etiquetas.

create table if not exists public.tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  cor text not null default '#0E7C7B',
  created_at timestamptz not null default now()
);

create unique index if not exists tags_user_nome_idx
  on public.tags (user_id, lower(nome));

create table if not exists public.lead_tags (
  lead_id uuid not null references public.leads(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (lead_id, tag_id)
);

create index if not exists lead_tags_user_idx on public.lead_tags (user_id);
create index if not exists lead_tags_lead_idx on public.lead_tags (lead_id);

alter table public.tags enable row level security;
alter table public.lead_tags enable row level security;

drop policy if exists "minhas etiquetas" on public.tags;
create policy "minhas etiquetas" on public.tags
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "minhas relacoes lead-etiqueta" on public.lead_tags;
create policy "minhas relacoes lead-etiqueta" on public.lead_tags
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================
-- 004-follow-ups-qualificacao-historico.sql
-- ============================================================
-- F7/F8/F9 — follow-ups, qualificação de perda e histórico de estágio.
-- Roda no SQL Editor do Supabase.

alter table public.leads
  add column if not exists lost_reason text,
  add column if not exists expected_close_date date;

create table if not exists public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  descricao text not null,
  due_date date not null,
  done boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists follow_ups_user_idx on public.follow_ups (user_id);
create index if not exists follow_ups_lead_idx on public.follow_ups (lead_id);

create table if not exists public.stage_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  de text,
  para text not null,
  created_at timestamptz not null default now()
);

create index if not exists stage_history_user_idx on public.stage_history (user_id);
create index if not exists stage_history_lead_idx on public.stage_history (lead_id);

alter table public.follow_ups enable row level security;
alter table public.stage_history enable row level security;

drop policy if exists "meus follow-ups" on public.follow_ups;
create policy "meus follow-ups" on public.follow_ups
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "meu historico de estagio" on public.stage_history;
create policy "meu historico de estagio" on public.stage_history
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================
-- 005-pipelines.sql
-- ============================================================
-- F13 — múltiplos pipelines por usuário.
-- Roda no SQL Editor do Supabase.

create table if not exists public.pipelines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  ordem integer not null default 0,
  created_at timestamptz not null default now()
);

create unique index if not exists pipelines_user_nome_idx
  on public.pipelines (user_id, lower(nome));

alter table public.leads
  add column if not exists pipeline_id uuid references public.pipelines(id) on delete set null;

create index if not exists pipelines_user_idx on public.pipelines (user_id);
create index if not exists leads_pipeline_idx on public.leads (pipeline_id);

alter table public.pipelines enable row level security;

drop policy if exists "meus pipelines" on public.pipelines;
create policy "meus pipelines" on public.pipelines
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Pipeline inicial para usuários já existentes.
insert into public.pipelines (user_id, nome, ordem)
select distinct l.user_id, 'Pipeline principal', 0
from public.leads l
where not exists (
  select 1 from public.pipelines p where p.user_id = l.user_id
);

update public.leads l
set pipeline_id = (
  select p.id from public.pipelines p where p.user_id = l.user_id order by p.ordem limit 1
)
where l.pipeline_id is null;

-- Pipeline automático para contas novas.
create or replace function public.criar_pipeline_inicial()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.pipelines (user_id, nome, ordem)
  values (new.id, 'Pipeline principal', 0);
  return new;
end $$;

drop trigger if exists ao_criar_usuario_pipeline on auth.users;
create trigger ao_criar_usuario_pipeline
  after insert on auth.users
  for each row execute function public.criar_pipeline_inicial();

-- Lead sem pipeline herda o primeiro do usuário (qualquer caminho de insert).
create or replace function public.definir_pipeline_padrao()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.pipeline_id is null then
    select id into new.pipeline_id
    from public.pipelines
    where user_id = new.user_id
    order by ordem
    limit 1;
  end if;
  return new;
end $$;

drop trigger if exists ao_inserir_lead_pipeline on public.leads;
create trigger ao_inserir_lead_pipeline
  before insert on public.leads
  for each row execute function public.definir_pipeline_padrao();

-- ============================================================
-- 006-equipe-workspaces.sql
-- ============================================================
-- F14/F15 — workspaces, papéis, convites e responsável pelo lead.
-- Roda no SQL Editor do Supabase. ETAPA DELICADA: faz backup antes.

-- 1. Workspaces e associação de usuários
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'vendedor'
    check (role in ('owner', 'admin', 'vendedor', 'visualizador')),
  email text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text,
  role text not null default 'vendedor'
    check (role in ('admin', 'vendedor', 'visualizador')),
  token_hash text not null unique,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

-- 2. Contas já existentes ganham um workspace pessoal
insert into public.workspaces (owner_id, nome)
select u.id, 'Meu workspace'
from auth.users u
where not exists (
  select 1 from public.workspace_members m where m.user_id = u.id
);

insert into public.workspace_members (workspace_id, user_id, role, email)
select w.id, w.owner_id, 'owner', u.email
from public.workspaces w
join auth.users u on u.id = w.owner_id
where not exists (
  select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id = w.owner_id
);

-- Contas novas também
create or replace function public.criar_workspace_inicial()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_workspace uuid;
begin
  insert into public.workspaces (owner_id, nome) values (new.id, 'Meu workspace') returning id into v_workspace;
  insert into public.workspace_members (workspace_id, user_id, role, email)
  values (v_workspace, new.id, 'owner', new.email);
  return new;
end $$;

drop trigger if exists ao_criar_usuario_workspace on auth.users;
create trigger ao_criar_usuario_workspace
  after insert on auth.users
  for each row execute function public.criar_workspace_inicial();

-- 3. Funções auxiliares (security definer evita recursão de RLS)
create or replace function public.workspace_do_usuario()
returns uuid language sql stable security definer set search_path = public as $$
  select workspace_id from public.workspace_members
  where user_id = auth.uid() and active
  order by created_at limit 1
$$;

create or replace function public.pode_escrever_no_workspace()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.workspace_members
    where user_id = auth.uid() and active
      and role in ('owner', 'admin', 'vendedor')
  )
$$;

-- 4. workspace_id nas tabelas de dados
alter table public.leads add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.tags add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.lead_tags add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.follow_ups add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.stage_history add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.pipelines add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.leads add column if not exists assigned_to uuid references auth.users(id) on delete set null;

update public.leads t set workspace_id = (select workspace_id from public.workspace_members where user_id = t.user_id limit 1) where t.workspace_id is null;
update public.tags t set workspace_id = (select workspace_id from public.workspace_members where user_id = t.user_id limit 1) where t.workspace_id is null;
update public.lead_tags t set workspace_id = (select workspace_id from public.workspace_members where user_id = t.user_id limit 1) where t.workspace_id is null;
update public.follow_ups t set workspace_id = (select workspace_id from public.workspace_members where user_id = t.user_id limit 1) where t.workspace_id is null;
update public.stage_history t set workspace_id = (select workspace_id from public.workspace_members where user_id = t.user_id limit 1) where t.workspace_id is null;
update public.pipelines t set workspace_id = (select workspace_id from public.workspace_members where user_id = t.user_id limit 1) where t.workspace_id is null;

create or replace function public.definir_workspace_padrao()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.workspace_id is null then
    new.workspace_id := public.workspace_do_usuario();
  end if;
  return new;
end $$;

drop trigger if exists ao_inserir_lead_workspace on public.leads;
create trigger ao_inserir_lead_workspace before insert on public.leads for each row execute function public.definir_workspace_padrao();
drop trigger if exists ao_inserir_tag_workspace on public.tags;
create trigger ao_inserir_tag_workspace before insert on public.tags for each row execute function public.definir_workspace_padrao();
drop trigger if exists ao_inserir_lead_tag_workspace on public.lead_tags;
create trigger ao_inserir_lead_tag_workspace before insert on public.lead_tags for each row execute function public.definir_workspace_padrao();
drop trigger if exists ao_inserir_followup_workspace on public.follow_ups;
create trigger ao_inserir_followup_workspace before insert on public.follow_ups for each row execute function public.definir_workspace_padrao();
drop trigger if exists ao_inserir_historico_workspace on public.stage_history;
create trigger ao_inserir_historico_workspace before insert on public.stage_history for each row execute function public.definir_workspace_padrao();
drop trigger if exists ao_inserir_pipeline_workspace on public.pipelines;
create trigger ao_inserir_pipeline_workspace before insert on public.pipelines for each row execute function public.definir_workspace_padrao();

-- 5. RLS das novas tabelas
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;

drop policy if exists "meu workspace" on public.workspaces;
create policy "meu workspace" on public.workspaces
  for all using (owner_id = auth.uid() or id = public.workspace_do_usuario());

drop policy if exists "membros do meu workspace" on public.workspace_members;
create policy "membros do meu workspace" on public.workspace_members
  for select using (workspace_id = public.workspace_do_usuario());

drop policy if exists "gestao de membros" on public.workspace_members;
create policy "gestao de membros" on public.workspace_members
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

drop policy if exists "convites do workspace" on public.workspace_invites;
create policy "convites do workspace" on public.workspace_invites
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

-- 6. Políticas de workspace nas tabelas de dados (somam-se às existentes)
drop policy if exists "workspace leitura leads" on public.leads;
create policy "workspace leitura leads" on public.leads
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace escrita leads" on public.leads;
create policy "workspace escrita leads" on public.leads
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

drop policy if exists "workspace leitura tags" on public.tags;
create policy "workspace leitura tags" on public.tags
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace escrita tags" on public.tags;
create policy "workspace escrita tags" on public.tags
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

drop policy if exists "workspace leitura lead_tags" on public.lead_tags;
create policy "workspace leitura lead_tags" on public.lead_tags
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace escrita lead_tags" on public.lead_tags;
create policy "workspace escrita lead_tags" on public.lead_tags
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

drop policy if exists "workspace leitura follow_ups" on public.follow_ups;
create policy "workspace leitura follow_ups" on public.follow_ups
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace escrita follow_ups" on public.follow_ups;
create policy "workspace escrita follow_ups" on public.follow_ups
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

drop policy if exists "workspace leitura stage_history" on public.stage_history;
create policy "workspace leitura stage_history" on public.stage_history
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace escrita stage_history" on public.stage_history;
create policy "workspace escrita stage_history" on public.stage_history
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

drop policy if exists "workspace leitura pipelines" on public.pipelines;
create policy "workspace leitura pipelines" on public.pipelines
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace escrita pipelines" on public.pipelines;
create policy "workspace escrita pipelines" on public.pipelines
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

-- 7. Interações herdam o acesso do lead
drop policy if exists "workspace leitura interacoes" on public.interactions;
create policy "workspace leitura interacoes" on public.interactions
  for select using (
    exists (select 1 from public.leads l where l.id = interactions.lead_id and l.workspace_id = public.workspace_do_usuario())
  );
drop policy if exists "workspace escrita interacoes" on public.interactions;
create policy "workspace escrita interacoes" on public.interactions
  for all using (
    public.pode_escrever_no_workspace() and
    exists (select 1 from public.leads l where l.id = interactions.lead_id and l.workspace_id = public.workspace_do_usuario())
  )
  with check (
    public.pode_escrever_no_workspace() and
    exists (select 1 from public.leads l where l.id = interactions.lead_id and l.workspace_id = public.workspace_do_usuario())
  );

-- 8. Aceitar convite
create or replace function public.aceitar_convite(token text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_convite public.workspace_invites; v_email text; v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then return false; end if;

  select * into v_convite
  from public.workspace_invites
  where token_hash = encode(sha256(convert_to(token, 'utf8')), 'hex')
    and accepted_at is null;

  if not found then return false; end if;

  select email into v_email from auth.users where id = v_uid;
  if v_convite.email is not null and v_convite.email <> ''
     and lower(coalesce(v_email, '')) <> lower(v_convite.email) then
    return false;
  end if;

  insert into public.workspace_members (workspace_id, user_id, role, email)
  values (v_convite.workspace_id, v_uid, v_convite.role, v_email)
  on conflict (workspace_id, user_id) do nothing;

  update public.workspace_invites set accepted_at = now() where id = v_convite.id;
  return true;
end $$;

grant execute on function public.aceitar_convite(text) to authenticated;



-- ===== 20261203000001_convite_aceite.sql =====

-- F14/F15 — corrige membro convidado que também tem workspace pessoal.
-- O helper passa a preferir o workspace de convite (não-owner) sobre o pessoal.

create or replace function public.workspace_do_usuario()
returns uuid language sql stable security definer set search_path = public as $$
  select workspace_id
  from public.workspace_members
  where user_id = auth.uid() and active
  order by (role = 'owner') asc, created_at desc
  limit 1
$$;

-- Vincula comercial@atenda.top ao workspace do owner e marca o convite como aceito.
insert into public.workspace_members (workspace_id, user_id, role, email)
select '950c910e-73a6-417d-a023-816a64b32cac', u.id, 'vendedor', u.email
from auth.users u
where lower(u.email) = 'comercial@atenda.top'
on conflict (workspace_id, user_id)
do update set role = 'vendedor', active = true;

update public.workspace_invites
set accepted_at = now()
where workspace_id = '950c910e-73a6-417d-a023-816a64b32cac'
  and lower(email) = 'comercial@atenda.top'
  and accepted_at is null;


-- ===== 20261214000000_f2_fundacao_uana.sql =====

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


-- ===== 20261214010000_realtime_conversas.sql =====

-- F2 — Realtime da Central de Conversação + updated_at automático.
-- Roda no SQL Editor do Supabase (idempotente).

create or replace function public.tocar_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists ao_atualizar_conversa on public.conversations;
create trigger ao_atualizar_conversa
  before update on public.conversations
  for each row execute function public.tocar_updated_at();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'conversations'
  ) then
    alter publication supabase_realtime add table public.conversations;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'conversation_messages'
  ) then
    alter publication supabase_realtime add table public.conversation_messages;
  end if;
end $$;


-- ===== 20261214020000_conversa_updated_at.sql =====

-- F3 — ao inserir mensagem, atualiza a conversa (ordenação da lista).
create or replace function public.tocar_conversa_na_mensagem()
returns trigger language plpgsql as $$
begin
  update public.conversations
  set updated_at = now()
  where id = new.conversation_id;
  return new;
end $$;

drop trigger if exists ao_inserir_mensagem_conversa on public.conversation_messages;
create trigger ao_inserir_mensagem_conversa
  after insert on public.conversation_messages
  for each row execute function public.tocar_conversa_na_mensagem();


-- ===== 20261214030000_handoff_optout.sql =====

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


-- ===== 20261215000000_ai_outreach_calendar.sql =====

-- F3.6 — disparo de IA pelo funil, dados qualificados no lead e calendário.

alter table public.leads
  add column if not exists ai_summary text,
  add column if not exists ai_data jsonb not null default '{}'::jsonb,
  add column if not exists ai_next_action text,
  add column if not exists ai_contacted_at timestamptz;

create table if not exists public.calendar_availability (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  slot_minutes integer not null default 30 check (slot_minutes between 10 and 180),
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index if not exists calendar_avail_ws_idx on public.calendar_availability (workspace_id, weekday);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  title text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'agendado'
    check (status in ('agendado', 'concluido', 'cancelado')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (end_at > start_at)
);
create index if not exists appointments_ws_date_idx on public.appointments (workspace_id, start_at);
create unique index if not exists appointments_ws_start_unique
  on public.appointments (workspace_id, start_at)
  where status <> 'cancelado';

alter table public.calendar_availability enable row level security;
alter table public.appointments enable row level security;

drop policy if exists "workspace leitura calendar_availability" on public.calendar_availability;
create policy "workspace leitura calendar_availability" on public.calendar_availability
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace escrita calendar_availability" on public.calendar_availability;
create policy "workspace escrita calendar_availability" on public.calendar_availability
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

drop policy if exists "workspace leitura appointments" on public.appointments;
create policy "workspace leitura appointments" on public.appointments
  for select using (workspace_id = public.workspace_do_usuario());
drop policy if exists "workspace escrita appointments" on public.appointments;
create policy "workspace escrita appointments" on public.appointments
  for all using (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace())
  with check (workspace_id = public.workspace_do_usuario() and public.pode_escrever_no_workspace());

drop trigger if exists ao_inserir_calendar_availability_workspace on public.calendar_availability;
create trigger ao_inserir_calendar_availability_workspace
  before insert on public.calendar_availability
  for each row execute function public.definir_workspace_padrao();

drop trigger if exists ao_inserir_appointments_workspace on public.appointments;
create trigger ao_inserir_appointments_workspace
  before insert on public.appointments
  for each row execute function public.definir_workspace_padrao();


-- ===== 20261215010000_voice_recordings_storage.sql =====

-- F5 — bucket privado de gravações de voz e leitura por workspace.
-- Os arquivos ficam em recordings/<workspace_id>/<call_id>.wav.

insert into storage.buckets (id, name, public)
values ('recordings', 'recordings', false)
on conflict (id) do update set public = false;

drop policy if exists "workspace le recordings" on storage.objects;
create policy "workspace le recordings" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'recordings'
    and (storage.foldername(name))[1] = public.workspace_do_usuario()::text
  );


-- ===== 20261215020000_fix_pipelines_workspace.sql =====

-- Corrige pipelines legados sem workspace e evita que novos leads caiam em
-- pipelines duplicados/pessoais que o funil do workspace não exibe.

-- 1) Pipelines antigos criados sem workspace: vincula ao workspace do usuário.
update public.pipelines p
set workspace_id = wm.workspace_id
from public.workspace_members wm
where p.workspace_id is null
  and wm.user_id = p.user_id
  and wm.active = true
  and not exists (
    select 1
    from public.pipelines p2
    where p2.workspace_id = wm.workspace_id
      and p2.nome = p.nome
  );

-- 2) Move leads de pipelines duplicados para o pipeline canônico do workspace.
with duplicados as (
  select
    id,
    workspace_id,
    nome,
    first_value(id) over (
      partition by workspace_id, nome
      order by created_at, id
    ) as canonico_id,
    row_number() over (
      partition by workspace_id, nome
      order by created_at, id
    ) as ordem_dup
  from public.pipelines
  where workspace_id is not null
)
update public.leads l
set pipeline_id = d.canonico_id
from duplicados d
where l.pipeline_id = d.id
  and d.ordem_dup > 1;

-- 3) Remove pipelines duplicados (mesmo workspace e mesmo nome).
with duplicados as (
  select
    id,
    row_number() over (
      partition by workspace_id, nome
      order by created_at, id
    ) as ordem_dup
  from public.pipelines
  where workspace_id is not null
)
delete from public.pipelines p
using duplicados d
where p.id = d.id
  and d.ordem_dup > 1;

-- 4) Pipeline padrão do lead passa a ser o pipeline do workspace (não o
-- pipeline pessoal do usuário), criando um se ainda não existir.
create or replace function public.definir_pipeline_padrao()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ws uuid;
  pid uuid;
begin
  if new.pipeline_id is null then
    ws := coalesce(new.workspace_id, public.workspace_do_usuario());
    if ws is not null then
      select id into pid
      from public.pipelines
      where workspace_id = ws
      order by ordem, created_at, id
      limit 1;

      if pid is null then
        insert into public.pipelines (workspace_id, user_id, nome, ordem)
        values (ws, new.user_id, 'Pipeline principal', 0)
        returning id into pid;
      end if;

      new.pipeline_id := pid;
    end if;
  end if;
  return new;
end;
$function$;


-- ===== 20261215030000_bulk_delete_leads.sql =====

-- Permite que vendedores apaguem leads que já podem editar (próprios ou sem
-- responsável), mantendo o escopo por workspace e o bloqueio do visualizador.

drop policy if exists "workspace apaga leads" on public.leads;
create policy "workspace apaga leads" on public.leads
  for delete using (
    workspace_id = public.workspace_do_usuario()
    and public.pode_escrever_no_workspace()
    and (
      public.meu_papel() in ('owner', 'admin')
      or assigned_to = auth.uid()
      or assigned_to is null
    )
  );


-- ===== 20261215040000_lead_contact_fields.sql =====

-- Contato alternativo/responsável capturado pela IA durante uma ligação.
alter table public.leads
  add column if not exists contact_name text,
  add column if not exists contact_phone text,
  add column if not exists contact_role text,
  add column if not exists contact_notes text,
  add column if not exists contact_saved_at timestamptz;


-- ===== 20261215041000_lead_contact_sector.sql =====

alter table public.leads
  add column if not exists contact_sector text;


-- ===== 20261224000000_confianca_conversao.sql =====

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


-- ===== 20261225000000_plataforma_ia.sql =====

-- Configuração nativa de IA da plataforma + administradores globais.
-- Credenciais de IA pertencem ao dono da plataforma, nunca ao workspace cliente.

create table if not exists public.platform_settings (
  id boolean primary key default true check (id),
  ai_provider text not null default 'openrouter',
  ai_base_url text not null default 'https://openrouter.ai/api/v1',
  ai_model_default text not null default 'google/gemini-2.0-flash',
  ai_model_fast text not null default 'google/gemini-2.0-flash',
  ai_model_reasoning text not null default 'google/gemini-2.0-flash',
  ai_api_key_ciphertext text,
  ai_api_key_hint text,
  ai_global_monthly_limit_usd numeric(12,2) not null default 0 check (ai_global_monthly_limit_usd >= 0),
  ai_automation_enabled boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (id)
values (true)
on conflict (id) do nothing;

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

create table if not exists public.platform_audit_log (
  id uuid primary key default gen_random_uuid(),
  ator uuid references auth.users(id) on delete set null,
  acao text not null,
  detalhe jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists platform_audit_created_idx on public.platform_audit_log (created_at desc);

-- Bootstrap: proprietário do workspace principal da AtendaTop.
insert into public.platform_admins (user_id, email)
select wm.user_id, coalesce(wm.email, u.email)
from public.workspace_members wm
join public.workspaces w on w.id = wm.workspace_id
left join auth.users u on u.id = wm.user_id
where w.id = '950c910e-73a6-417d-a023-816a64b32cac'
  and wm.role = 'owner'
  and wm.active = true
order by wm.created_at asc
limit 1
on conflict (user_id) do nothing;

alter table public.platform_settings enable row level security;
alter table public.platform_admins enable row level security;
alter table public.platform_audit_log enable row level security;

-- Sem policies para anon/authenticated: leitura e escrita apenas via service_role
-- nas rotas server-side que validam o proprietário da plataforma.
revoke all on table public.platform_settings from anon, authenticated;
revoke all on table public.platform_admins from anon, authenticated;
revoke all on table public.platform_audit_log from anon, authenticated;


-- ===== 20261225010000_telefonia_sip_padrao.sql =====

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


-- ===== 20261225020000_claim_stale_campanhas.sql =====

-- Permite recuperar itens presos em 'dialing' por falha do worker (claim expirado).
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
         c.caller_id as caller,
         case when cl.status = 'dialing' then cl.attempts else cl.attempts + 1 end as attempt,
         c.max_attempts as max_att, c.concurrency as conc
  into v_row
  from public.call_campaign_leads cl
  join public.call_campaigns c on c.id = cl.campaign_id
  where (
      (cl.status in ('pending', 'scheduled') and cl.next_attempt_at <= now())
      or (cl.status = 'dialing' and cl.claimed_at < now() - interval '16 minutes')
    )
    and cl.attempts < c.max_attempts
    and c.status = 'active'
    and (c.starts_at is null or c.starts_at <= now())
    and (c.ends_at is null or c.ends_at >= now())
    and (now() at time zone c.timezone)::time >= c.window_start
    and (now() at time zone c.timezone)::time < c.window_end
  order by cl.priority desc, cl.next_attempt_at asc, cl.created_at asc
  for update of cl skip locked
  limit 1;

  if v_row.cl_id is null then return; end if;

  update public.call_campaign_leads
  set status = 'dialing',
      attempts = case when status = 'dialing' then attempts else attempts + 1 end,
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


-- ===== 20261225030000_landing_leads.sql =====

-- Landing page Fluana: captura de leads de demonstração e eventos de funil.
-- Acesso apenas via service_role nas rotas server-side (sem sessão pública).

create table if not exists public.landing_leads (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  empresa text not null,
  whatsapp text not null,
  email text,
  canal_principal text,
  volume_aproximado text,
  mensagem text,
  origem text not null default 'landing_fluana',
  utm_source text,
  utm_medium text,
  utm_campaign text,
  consentimento boolean not null default false,
  consentimento_em timestamptz,
  status text not null default 'novo' check (status in ('novo', 'contatado', 'qualificado', 'demo_agendada', 'perdido')),
  crm_lead_id uuid references public.leads(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists landing_leads_created_idx on public.landing_leads (created_at desc);
create index if not exists landing_leads_status_idx on public.landing_leads (status, created_at desc);

create table if not exists public.landing_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  path text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists landing_events_created_idx on public.landing_events (event_type, created_at desc);

alter table public.landing_leads enable row level security;
alter table public.landing_events enable row level security;

revoke all on table public.landing_leads from anon, authenticated;
revoke all on table public.landing_events from anon, authenticated;


-- ===== 20261225040000_planos_limites.sql =====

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


-- ===== 20261225050000_audio_whatsapp.sql =====

-- Áudio no WhatsApp: transcrição/síntese nativas, voz por agente e retenção.

alter table public.conversation_messages
  add column if not exists audio_duration_s integer,
  add column if not exists transcription_status text not null default 'nao_aplicavel'
    check (transcription_status in ('pendente', 'transcrevendo', 'pronta', 'falhou', 'nao_aplicavel')),
  add column if not exists transcription_confidence numeric(4,3);

alter table public.ai_agents
  add column if not exists voice_enabled boolean not null default true,
  add column if not exists voice_reply_mode text not null default 'espelhar'
    check (voice_reply_mode in ('espelhar', 'texto', 'audio')),
  add column if not exists voice_name text,
  add column if not exists voice_speed numeric(3,2) not null default 1.0
    check (voice_speed between 0.5 and 2.0);

alter table public.platform_settings
  add column if not exists transcription_provider text not null default 'openrouter',
  add column if not exists transcription_model text not null default 'openai/whisper-large-v3',
  add column if not exists transcription_cost_per_min_usd numeric(10,6) not null default 0.006,
  add column if not exists tts_provider text not null default 'openrouter',
  add column if not exists tts_model text not null default 'openai/gpt-4o-mini-tts',
  add column if not exists tts_cost_per_min_usd numeric(10,6) not null default 0.015,
  add column if not exists voice_catalog jsonb not null default '[
    {"id":"feminina-calma","rotulo":"Feminina calma","provider_voice":"nova","idioma":"pt-BR"},
    {"id":"feminina-clara","rotulo":"Feminina clara","provider_voice":"shimmer","idioma":"pt-BR"},
    {"id":"masculina-natural","rotulo":"Masculina natural","provider_voice":"onyx","idioma":"pt-BR"},
    {"id":"neutra","rotulo":"Neutra","provider_voice":"alloy","idioma":"pt-BR"}
  ]'::jsonb;

-- Bucket privado de áudios do WhatsApp: {workspace_id}/{conversation_id}/{message_id}.ogg|mp3
insert into storage.buckets (id, name, public)
values ('whatsapp-audio', 'whatsapp-audio', false)
on conflict (id) do update set public = false;

drop policy if exists "workspace le whatsapp-audio" on storage.objects;
create policy "workspace le whatsapp-audio" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'whatsapp-audio'
    and (storage.foldername(name))[1] = public.workspace_do_usuario()::text
  );


-- ===== 20261225060000_asaas_cobranca.sql =====

-- Cobrança recorrente das assinaturas pelo Asaas (preparação).
-- Chaves/documentos nunca ficam aqui: só os IDs externos da assinatura/cliente.

alter table public.workspace_subscriptions
  add column if not exists asaas_customer_id text,
  add column if not exists asaas_subscription_id text;

create index if not exists subscriptions_asaas_idx
  on public.workspace_subscriptions (asaas_subscription_id);

-- Registro idempotente dos eventos de webhook (só metadados, sem dados de pagamento).
create table if not exists public.billing_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'asaas',
  event_type text not null,
  external_key text not null,
  external_id text,
  workspace_id uuid references public.workspaces(id) on delete set null,
  status text,
  created_at timestamptz not null default now(),
  unique (provider, external_key)
);

alter table public.billing_events enable row level security;
-- Sem policies: acesso apenas pelo servidor (service role) nas rotas de webhook/painel.


-- ===== 20261225070000_nome_empresa_padrao.sql =====

-- Nome padrão da empresa de quem se cadastra: nunca "Meu workspace".
-- Usa o nome da empresa informado no cadastro (metadata) ou o prefixo do e-mail.

create or replace function public.criar_workspace_inicial()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_workspace uuid;
  v_nome text;
begin
  v_nome := coalesce(
    nullif(new.raw_user_meta_data ->> 'empresa', ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Minha empresa'
  );
  insert into public.workspaces (owner_id, nome) values (new.id, v_nome) returning id into v_workspace;
  insert into public.workspace_members (workspace_id, user_id, role, email)
  values (v_workspace, new.id, 'owner', new.email) on conflict do nothing;
  insert into public.workspace_settings (workspace_id) values (v_workspace) on conflict do nothing;
  return new;
end;
$$;

-- Renomear empresas que ficaram com o nome padrão antigo.
update public.workspaces w
set nome = coalesce(
  nullif((select split_part(email, '@', 1) from auth.users u where u.id = w.owner_id), ''),
  'Minha empresa'
)
where w.nome = 'Meu workspace';

-- ===== 20261226000000_asaas_integracao.sql =====

-- Configuração da integração Asaas do proprietário, separada dos clientes.
-- Credenciais ficam criptografadas em platform_settings (mesmo padrão da IA nativa).

alter table public.platform_settings
  add column if not exists asaas_env text not null default 'production'
    check (asaas_env in ('sandbox', 'production')),
  add column if not exists asaas_base_url text,
  add column if not exists asaas_api_key_ciphertext text,
  add column if not exists asaas_api_key_hint text,
  add column if not exists asaas_webhook_token_ciphertext text;

-- ===== 20261226010000_whatsapp_qr_connect.sql =====

-- Estado de conexão por QR Code e registro automático de webhook por instância.

alter table public.whatsapp_instances
  add column if not exists connection_status text not null default 'pending'
    check (connection_status in ('pending', 'connected', 'disconnected')),
  add column if not exists phone_number text,
  add column if not exists webhook_configured boolean not null default false,
  add column if not exists connected_at timestamptz,
  add column if not exists qr_generated_at timestamptz;

-- ===== 20261226020000_plataforma_admin_painel.sql =====

-- Administradores da plataforma passam a ser configurados somente pelo painel.
-- Neutraliza os vínculos inseridos por código nas migrations 00001 e 019.

alter table public.platform_admins
  add column if not exists origem text not null default 'painel'
    check (origem in ('painel', 'bootstrap_legado'));

-- Marca como legado o dono do workspace fixo inserido por 20261225000000_plataforma_ia.sql.
-- A autorização passa a ignorar linhas bootstrap_legado até serem configuradas no painel.
update public.platform_admins a
set origem = 'bootstrap_legado'
where a.origem = 'painel'
  and exists (
    select 1 from public.workspace_members wm
    where wm.user_id = a.user_id
      and wm.workspace_id = '950c910e-73a6-417d-a023-816a64b32cac'
      and wm.role = 'owner'
      and wm.active = true
  );

-- Remove o vínculo de comercial@atenda.top inserido por 20261203000001_convite_aceite.sql.
delete from public.workspace_members
where workspace_id = '950c910e-73a6-417d-a023-816a64b32cac'
  and lower(coalesce(email, '')) = 'comercial@atenda.top'
  and role = 'vendedor';

update public.workspace_invites
set accepted_at = null
where workspace_id = '950c910e-73a6-417d-a023-816a64b32cac'
  and lower(email) = 'comercial@atenda.top'
  and accepted_at is not null;

-- ===== 20261226030000_whatsapp_webhook_secret.sql =====

-- Segredo do webhook WhatsApp configurável pelo painel do proprietário.
-- Mantém WHATSAPP_WEBHOOK_SECRET como fallback de ambiente.

alter table public.platform_settings
  add column if not exists whatsapp_webhook_secret_ciphertext text;

-- ===== 20261226040000_fix_validar_workspace_relacoes.sql =====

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

-- ===== 20261226050000_limpar_modelos_audio_hardcoded.sql =====

-- Remove IDs de modelo de áudio fixos no schema/valor atual que não existem
-- mais no OpenRouter. A configuração passa a ser feita em /plataforma → Integrações.

alter table public.platform_settings
  alter column transcription_model set default '',
  alter column tts_model set default '';

update public.platform_settings
set transcription_model = case
      when transcription_model in (
        'openai/whisper-large-v3',
        'openai/whisper-large-v3-turbo'
      ) then ''
      else transcription_model
    end,
    tts_model = case
      when tts_model = 'openai/gpt-4o-mini-tts' then ''
      else tts_model
    end;

-- ===== 20261227000000_followup_automatico_simples.sql =====

-- Follow-up automático simples para conversas WhatsApp:
-- configuração por workspace em workspace_settings, estado por conversa.

alter table public.workspace_settings
  add column if not exists followup_enabled boolean not null default false,
  add column if not exists followup_inactivity_minutes integer not null default 30 check (followup_inactivity_minutes >= 5),
  add column if not exists followup_interval_hours integer not null default 24 check (followup_interval_hours >= 1),
  add column if not exists followup_max_attempts integer not null default 2 check (followup_max_attempts between 1 and 5),
  add column if not exists followup_business_hours_only boolean not null default true,
  add column if not exists followup_template text not null default 'Olá, ficou alguma dúvida?';

alter table public.conversations
  add column if not exists last_inbound_at timestamptz,
  add column if not exists followup_attempts integer not null default 0,
  add column if not exists followup_next_at timestamptz,
  add column if not exists followup_stopped boolean not null default false;

-- ===== 20261227010000_followup_parar_ao_handoff.sql =====

-- Para o follow-up automático quando a conversa sai da IA (handoff, opt-out, encerrada).

create or replace function public.parar_followup_ao_handoff()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'aberta' or new.responsavel <> 'ai' then
    new.followup_stopped := true;
    new.followup_next_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists antes_de_alterar_conversa_followup on public.conversations;
create trigger antes_de_alterar_conversa_followup
  before insert or update of status, responsavel on public.conversations
  for each row execute function public.parar_followup_ao_handoff();
