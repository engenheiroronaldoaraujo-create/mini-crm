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
