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
