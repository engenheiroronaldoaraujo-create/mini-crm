-- M1/M2 — colunas de localização e segmento para busca/filtro no funil.
-- Roda no SQL Editor do Supabase antes de importar novos CSVs.
-- A tabela leads já tem RLS; novas colunas herdam as políticas existentes.

alter table public.leads
  add column if not exists cidade text,
  add column if not exists segmento text;

-- Preenche quem já foi importado a partir da observação gerada pela importação.
update public.leads
set segmento = substring(observacao from 'Segmento: ([^' || chr(10) || ']+)')
where segmento is null and observacao like '%Segmento: %';

update public.leads
set cidade = substring(observacao from 'Local: ([^' || chr(10) || ']+)')
where cidade is null and observacao like '%Local: %';

create index if not exists leads_cidade_idx on public.leads (cidade);
create index if not exists leads_segmento_idx on public.leads (segmento);
