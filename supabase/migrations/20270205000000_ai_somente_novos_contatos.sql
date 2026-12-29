-- Modo "IA atende somente novos contatos".
-- Quando ativado, leads já existentes ficam com ai_mode = 'paused' (podem ser
-- reativados individualmente) e novos contatos continuam com IA ativa.

alter table public.workspace_settings
  add column if not exists ai_only_new_contacts boolean not null default false;
