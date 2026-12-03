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
