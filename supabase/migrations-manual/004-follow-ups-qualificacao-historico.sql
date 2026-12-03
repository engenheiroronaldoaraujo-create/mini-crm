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
