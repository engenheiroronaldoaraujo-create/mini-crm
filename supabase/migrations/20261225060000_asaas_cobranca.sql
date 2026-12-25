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
