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
