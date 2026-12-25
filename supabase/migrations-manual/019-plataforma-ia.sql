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
