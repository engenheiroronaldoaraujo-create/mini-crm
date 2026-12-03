-- M3/M4 — site do lead, usado no card/detalhe e na importação.
-- Roda no SQL Editor do Supabase antes de importar novos CSVs.

alter table public.leads
  add column if not exists site text;

-- Preenche quem já foi importado a partir da observação gerada pela importação.
update public.leads
set site = substring(observacao from 'Site: ([^' || chr(10) || ']+)')
where site is null and observacao like '%Site: %';
