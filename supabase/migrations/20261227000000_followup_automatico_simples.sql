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
