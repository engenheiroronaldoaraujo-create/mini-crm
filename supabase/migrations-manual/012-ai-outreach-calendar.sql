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
