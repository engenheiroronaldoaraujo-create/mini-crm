alter table public.leads
  add column if not exists contact_sector text;
