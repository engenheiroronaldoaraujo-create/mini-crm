-- Follow-up automático por estágio do funil.
-- O lead entra no fluxo ao ser movido para o estágio "followup"
-- (Follow-up Automático) e é cancelado ao sair desse estágio.

alter table public.leads drop constraint if exists leads_status_check;
alter table public.leads add constraint leads_status_check
  check (status in ('new', 'contacted', 'negotiation', 'followup', 'closed', 'lost'));

create table if not exists public.lead_followups (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lead_id uuid not null unique references public.leads(id) on delete cascade,
  status text not null default 'ativo'
    check (status in ('ativo', 'pausado', 'concluido', 'cancelado')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz,
  started_at timestamptz not null default now(),
  last_attempt_at timestamptz,
  last_inbound_at timestamptz,
  last_error text,
  paused_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lead_followups_workspace_idx
  on public.lead_followups (workspace_id);
create index if not exists lead_followups_due_idx
  on public.lead_followups (workspace_id, next_attempt_at)
  where status = 'ativo';

create table if not exists public.lead_followup_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  enrollment_id uuid references public.lead_followups(id) on delete cascade,
  tipo text not null check (tipo in (
    'inscrito',
    'tentativa_enviada',
    'tentativa_falha',
    'resposta',
    'pausado',
    'retomado',
    'concluido',
    'cancelado'
  )),
  detalhe text,
  created_at timestamptz not null default now()
);

create index if not exists lead_followup_events_lead_idx
  on public.lead_followup_events (lead_id, created_at desc);
create index if not exists lead_followup_events_ws_idx
  on public.lead_followup_events (workspace_id, created_at desc);

alter table public.lead_followups enable row level security;
alter table public.lead_followup_events enable row level security;

drop policy if exists "workspace leitura lead_followups" on public.lead_followups;
create policy "workspace leitura lead_followups" on public.lead_followups
  for select using (workspace_id = public.workspace_do_usuario());

drop policy if exists "workspace leitura lead_followup_events" on public.lead_followup_events;
create policy "workspace leitura lead_followup_events" on public.lead_followup_events
  for select using (workspace_id = public.workspace_do_usuario());

-- Inscrição/cancelamento automáticos conforme o estágio do lead.
create or replace function public.sincronizar_followup_do_lead()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_enrollment_id uuid;
  v_minutos integer := 30;
begin
  if new.workspace_id is null then
    return new;
  end if;

  if new.status = 'followup'
     and (tg_op = 'INSERT' or old.status is distinct from 'followup') then
    select coalesce(followup_inactivity_minutes, 30)
      into v_minutos
      from public.workspace_settings
      where workspace_id = new.workspace_id;
    if v_minutos is null then
      v_minutos := 30;
    end if;

    insert into public.lead_followups (
      workspace_id,
      lead_id,
      status,
      attempts,
      next_attempt_at,
      started_at,
      updated_at
    )
    values (
      new.workspace_id,
      new.id,
      'ativo',
      0,
      now() + make_interval(mins => v_minutos),
      now(),
      now()
    )
    on conflict (lead_id) do update set
      workspace_id = excluded.workspace_id,
      status = 'ativo',
      attempts = 0,
      next_attempt_at = excluded.next_attempt_at,
      started_at = excluded.started_at,
      last_attempt_at = null,
      last_inbound_at = null,
      last_error = null,
      paused_reason = null,
      updated_at = now()
    returning id into v_enrollment_id;

    insert into public.lead_followup_events (
      workspace_id,
      lead_id,
      enrollment_id,
      tipo,
      detalhe
    )
    values (
      new.workspace_id,
      new.id,
      v_enrollment_id,
      'inscrito',
      'Lead movido para o estágio Follow-up Automático.'
    );
  elsif tg_op = 'UPDATE'
        and old.status = 'followup'
        and new.status is distinct from 'followup' then
    update public.lead_followups
      set status = 'cancelado',
          next_attempt_at = null,
          paused_reason = null,
          updated_at = now()
      where lead_id = new.id
        and status in ('ativo', 'pausado')
      returning id into v_enrollment_id;

    if v_enrollment_id is not null then
      insert into public.lead_followup_events (
        workspace_id,
        lead_id,
        enrollment_id,
        tipo,
        detalhe
      )
      values (
        new.workspace_id,
        new.id,
        v_enrollment_id,
        'cancelado',
        'Lead saiu do estágio Follow-up Automático.'
      );
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists ao_mudar_estagio_followup on public.leads;
create trigger ao_mudar_estagio_followup
  after insert or update of status on public.leads
  for each row execute function public.sincronizar_followup_do_lead();

-- Realtime para a régua do follow-up no detalhe do lead.
alter table public.lead_followups replica identity full;
alter table public.lead_followup_events replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'lead_followups'
  ) then
    alter publication supabase_realtime add table public.lead_followups;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'lead_followup_events'
  ) then
    alter publication supabase_realtime add table public.lead_followup_events;
  end if;
end $$;
