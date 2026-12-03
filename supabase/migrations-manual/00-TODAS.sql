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
